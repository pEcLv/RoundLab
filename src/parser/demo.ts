import { CLIP_AFTER_MS, CLIP_BEFORE_MS } from '../domain/sample'
import { replayClipSchema, type Frame, type Pose, type ReplayClip, type Vec3 } from '../domain/schema'

/**
 * 解析库与产品之间的适配层，浏览器 WASM 与 Node 原生模块共用。
 * 输出统一为 domain 的坐标约定：Z 向上，yaw 左转为正，pitch 向下为正。
 * 尚未用真实录像核对过字段与轴向，见 docs/spike.md。
 */
export interface DemoApi {
  header(): unknown
  events(names: string[], playerProps: string[], otherProps: string[]): unknown
  ticks(props: string[], ticks: number[]): unknown
}

export type OpenStage = 'loading' | 'reading' | 'header' | 'deaths' | 'time'

/** message 可直接给用户看，detail 是解析库的原始错误。 */
export class DemoProblem extends Error {
  constructor(message: string, readonly detail = '') {
    super(message)
  }
}

type Row = Record<string, unknown>
type Round = { number: number; startTick: number; endTick: number }
export type Death = { id: string; tick: number; round: Round; victim: string; killer: string | null }
export type DemoIndex = {
  map: string
  tickRate: number
  /** 局内短 ID → 名字。账号 ID 只留在 keys 里，不离开解析线程。 */
  players: { id: string; name: string }[]
  keys: Map<string, string>
  deaths: Death[]
}

const TICK_PROPS = ['X', 'Y', 'Z', 'yaw', 'pitch', 'is_alive', 'game_time']

// wasm-bindgen 可能返回 Map，也可能返回普通对象。
const plain = (v: unknown): Row => (v instanceof Map ? Object.fromEntries(v) : ((v ?? {}) as Row))
const toRows = (v: unknown): Row[] => (Array.isArray(v) ? v.map(plain) : [])
const num = (v: unknown): number | undefined => {
  if (typeof v === 'bigint') return Number(v)
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** 64 位 ID 只按字符串处理。已经被转成不安全整数时宁可报错，也不能把两名玩家认成一个。 */
const playerKey = (id: unknown, name: unknown): string | null => {
  if (typeof id === 'number' && !Number.isSafeInteger(id)) throw new DemoProblem('解析器返回的玩家标识丢失了精度，无法区分玩家。')
  const key = typeof id === 'string' || typeof id === 'number' || typeof id === 'bigint' ? String(id) : ''
  if (key && key !== '0') return `id:${key}`
  // 机器人没有账号 ID，只能按名字区分。
  return str(name) ? `bot:${str(name)}` : null
}

export const explain = (e: unknown): DemoProblem => {
  if (e instanceof DemoProblem) return e
  const detail = e instanceof Error ? e.message : String(e)
  if (/EndsEarly|OutOfBytes/i.test(detail)) return new DemoProblem('录像不完整，可能没有下载完或被截断。', detail)
  if (/IllegalPathOp|EntityNotFound|NoDecoder|ClassMapper|ClassNotFound|UnknownDemoCmd|Malformed|out of bounds|unreachable/i.test(detail))
    return new DemoProblem('解析器读不懂这份录像，它可能来自更新的游戏版本，也可能已经损坏。', detail)
  if (/memory|allocation|Array buffer/i.test(detail)) return new DemoProblem('内存不够，读不下这份录像。', detail)
  return new DemoProblem('解析器中途出错，没能读完这份录像。', detail)
}

const attempt = <T>(fn: () => T): T => {
  try {
    return fn()
  } catch (e) {
    throw explain(e)
  }
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1]

/** 用录像自带时间换算每秒 tick 数，不写死 64。 */
const measureTickRate = (samples: [tick: number, seconds: number][]): number | null => {
  const s = [...samples].sort((a, b) => a[0] - b[0])
  const rates = s.slice(1).flatMap(([tick, sec], i) => {
    const [t0, s0] = s[i]!
    return sec - s0 > 0.5 ? [(tick - t0) / (sec - s0)] : []
  })
  const rate = median(rates)
  return rate !== undefined && rate >= 8 && rate <= 256 ? rate : null
}

export const openDemo = (api: DemoApi, onStage: (s: OpenStage) => void = () => {}): DemoIndex => {
  onStage('header')
  const header = plain(attempt(() => api.header()))
  onStage('deaths')
  const rows = toRows(
    attempt(() => api.events(['player_death', 'round_start'], ['game_time'], ['total_rounds_played', 'is_warmup_period'])),
  )
  const deathRows = rows.filter((r) => r.event_name === 'player_death' && r.is_warmup_period !== true && num(r.tick) !== undefined)
  // 没有事件也可能是解析器安静地跳过了读不懂的内容，不能说成「没有人死亡」。
  if (deathRows.length === 0) throw new DemoProblem('没有读到死亡事件。录像可能太短，或来自解析器还不支持的游戏版本。')
  const starts = [...new Set(rows.filter((r) => r.event_name === 'round_start').flatMap((r) => num(r.tick) ?? []))].sort((a, b) => a - b)
  if (starts.length === 0) throw new DemoProblem('录像里没有回合开始的记录，无法保证片段不跨回合。')

  onStage('time')
  const timeOf = (r: Row) => num(r.game_time) ?? num(r.user_game_time)
  let samples = deathRows.flatMap((r): [number, number][] => (timeOf(r) === undefined ? [] : [[num(r.tick)!, timeOf(r)!]]))
  let tickRate = measureTickRate(samples)
  if (tickRate === null) {
    const t = num(deathRows[0]!.tick)!
    samples = toRows(attempt(() => api.ticks(['game_time'], [t - 256, t - 128, t]))).flatMap((r): [number, number][] =>
      num(r.tick) === undefined || num(r.game_time) === undefined ? [] : [[num(r.tick)!, num(r.game_time)!]],
    )
    tickRate = measureTickRate(samples)
  }
  if (tickRate === null) throw new DemoProblem('录像里缺少时间信息，无法换算片段长度。')

  const keys = new Map<string, string>()
  const players: DemoIndex['players'] = []
  const shortId = (id: unknown, name: unknown): string | null => {
    const key = playerKey(id, name)
    if (key === null) return null
    let short = keys.get(key)
    if (!short) {
      short = `p${keys.size + 1}`
      keys.set(key, short)
      players.push({ id: short, name: str(name) || `玩家 ${keys.size}` })
    }
    return short
  }

  const rounds = new Map<number, Round>()
  const roundOf = (tick: number, played: number | undefined): Round | null => {
    const i = starts.findLastIndex((s) => s <= tick)
    if (i < 0) return null
    let round = rounds.get(i)
    if (!round) {
      // 回合结束后计数会先加一，所以整段以第一次死亡时的计数为准。
      round = { number: (played ?? i) + 1, startTick: starts[i]!, endTick: starts[i + 1] ?? Infinity }
      rounds.set(i, round)
    }
    return round
  }

  const deaths = [...deathRows]
    .sort((a, b) => num(a.tick)! - num(b.tick)!)
    .flatMap((r, i): Death[] => {
      const tick = num(r.tick)!
      const victim = shortId(r.user_steamid, r.user_name)
      const round = roundOf(tick, num(r.total_rounds_played))
      if (!victim || !round) return []
      return [{ id: `d${i + 1}`, tick, round, victim, killer: shortId(r.attacker_steamid, r.attacker_name) }]
    })
  if (deaths.length === 0) throw new DemoProblem('死亡事件缺少玩家或回合信息，无法使用。')
  return { map: str(header.map_name) || '未知地图', tickRate, players, keys, deaths }
}

/** 取死亡前 5 秒至后 2 秒，并在回合边界截断。每次调用都会让解析库重新扫描录像。 */
export const readClip = (api: DemoApi, index: DemoIndex, deathId: string): ReplayClip => {
  const death = index.deaths.find((d) => d.id === deathId)
  if (!death) throw new DemoProblem('找不到这次死亡。')
  const { round, tick, victim, killer } = death
  const from = Math.max(round.startTick, tick - Math.floor((CLIP_BEFORE_MS / 1000) * index.tickRate))
  const to = Math.min(round.endTick - 1, tick + Math.floor((CLIP_AFTER_MS / 1000) * index.tickRate))
  const wanted = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const rows = toRows(attempt(() => api.ticks(TICK_PROPS, wanted)))

  const byTick = new Map<number, { seconds?: number; players: Map<string, Pose> }>()
  for (const r of rows) {
    const t = num(r.tick)
    if (t === undefined || t < from || t > to) continue
    let entry = byTick.get(t)
    if (!entry) byTick.set(t, (entry = { players: new Map() }))
    entry.seconds ??= num(r.game_time)
    const key = playerKey(r.steamid, r.name)
    const id = key && index.keys.get(key)
    const pos = [num(r.X), num(r.Y), num(r.Z)]
    // 坐标或存活状态缺失时当作没有这名玩家的数据，由取样规则给出原因。
    if (!id || pos.some((v) => v === undefined) || typeof r.is_alive !== 'boolean') continue
    const yawDeg = num(r.yaw)
    const pitchDeg = num(r.pitch)
    entry.players.set(id, {
      id,
      alive: r.is_alive,
      pos: pos as Vec3,
      // 没有已核实的眼高字段，不拿常量代替。生成的练习会标注「仅水平」。
      ...(yawDeg !== undefined && { yawDeg }),
      ...(pitchDeg !== undefined && { pitchDeg }),
    })
  }
  const sorted = [...byTick.entries()].sort((a, b) => a[0] - b[0])
  if (sorted.length === 0) throw new DemoProblem('没有读到这次死亡附近的轨迹。')

  const byTicks = (t: number) => ((t - round.startTick) / index.tickRate) * 1000
  const timed = sorted.find(([, e]) => e.seconds !== undefined)
  const zero = timed && timed[1].seconds! - byTicks(timed[0]) / 1000
  const toMs = (t: number, seconds: number | undefined) =>
    zero === undefined || seconds === undefined ? byTicks(t) : (seconds - zero) * 1000
  const frames: Frame[] = sorted.map(([t, e]) => ({ tick: t, tMs: toMs(t, e.seconds), players: [...e.players.values()] }))
  const parsed = replayClipSchema.safeParse({
    version: 1,
    map: index.map,
    round: round.number,
    event: { tick, tMs: toMs(tick, byTick.get(tick)?.seconds), victim, killer },
    frames,
  })
  if (!parsed.success) throw new DemoProblem('这段轨迹的数据前后矛盾，不能使用。', parsed.error.issues[0]?.message)
  return parsed.data
}
