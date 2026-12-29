import { describe, expect, it } from 'vitest'
import { fovFromHorizontal } from '../src/domain/angle'
import { parseReplayFile, thinClip } from '../src/domain/replayFile'
import { createDrill, MAX_SAMPLE_GAP_MS } from '../src/domain/sample'
import type { Pose, ReplayClip } from '../src/domain/schema'
import { createExampleMatch } from '../src/example/exampleMatch'
import { DemoProblem, explain, openDemo, readClip, type DemoApi } from '../src/parser/demo'

/** 模拟解析库的返回形状。形状取自解析库文档，真实录像是否一致仍需核对。 */
const HZ = 64
const T0 = 1000
const ME = '76561198000000001'
const FOE = '76561198000000002'
type Row = Record<string, unknown>
const seconds = (tick: number) => 12.5 + tick / HZ

const death = (tick: number, played: number, extra: Row = {}): Row => ({
  event_name: 'player_death', tick, total_rounds_played: played, is_warmup_period: false, user_game_time: seconds(tick),
  user_steamid: ME, user_name: '甲', attacker_steamid: FOE, attacker_name: '乙', ...extra,
})
const start = (tick: number): Row => ({ event_name: 'round_start', tick })
const pose = (tick: number, steamid: string, name: string, extra: Row = {}): Row => ({
  tick, steamid, name, X: steamid === ME ? 0 : 100, Y: steamid === ME ? 0 : -100, Z: 0, yaw: 0, pitch: 3, is_alive: true,
  game_time: seconds(tick), ...extra,
})
const api = (events: Row[], over: Partial<DemoApi> = {}, tweak: (r: Row) => Row = (r) => r): DemoApi & { asked: number[][] } => {
  const asked: number[][] = []
  return {
    asked,
    header: () => new Map([['map_name', 'demo_map']]),
    events: () => events,
    ticks: (_, ticks) => {
      asked.push(ticks)
      return ticks.flatMap((t) => [pose(t, ME, '甲'), pose(t, FOE, '乙')]).map(tweak)
    },
    ...over,
  }
}
const standard = () => [start(T0), death(T0 + 640, 0), start(5000), death(5128, 1), death(5400, 1, { attacker_steamid: null, attacker_name: null })]
const problem = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DemoProblem) return e.message
    throw e
  }
  return '没有报错'
}

describe('录像索引', () => {
  it('映射为短 ID，账号 ID 不进入玩家列表与片段', () => {
    const a = api(standard())
    const index = openDemo(a)
    expect(index.players).toEqual([{ id: 'p1', name: '甲' }, { id: 'p2', name: '乙' }])
    expect(index.deaths.map((d) => [d.round.number, d.victim, d.killer])).toEqual([[1, 'p1', 'p2'], [2, 'p1', 'p2'], [2, 'p1', null]])
    expect(JSON.stringify([index.players, readClip(a, index, 'd1')])).not.toMatch(/7656119|甲.*甲/)
  })
  it('按录像时间换算 tick 率', () => {
    expect(openDemo(api(standard())).tickRate).toBeCloseTo(64, 6)
    const half = standard().map((r) => (r.user_game_time ? { ...r, user_game_time: Number(r.tick) / 32 } : r))
    expect(openDemo(api(half)).tickRate).toBeCloseTo(32, 6)
  })
  it('事件不带时间时改用轨迹里的时间', () => {
    const rows = standard().map(({ user_game_time: _, ...r }) => r)
    expect(openDemo(api(rows, {}, (r) => ({ ...r, game_time: Number(r.tick) / 128 }))).tickRate).toBeCloseTo(128, 6)
    expect(problem(() => openDemo(api(rows, { ticks: () => [] })))).toContain('缺少时间信息')
  })
  it('回合结束后的死亡仍归入同一回合', () => {
    const rows = [start(T0), death(T0 + 640, 4), death(T0 + 900, 5)]
    expect(openDemo(api(rows)).deaths.map((d) => d.round.number)).toEqual([5, 5])
  })
  it('排除热身，机器人按名字区分', () => {
    const rows = [
      start(T0), death(T0 + 64, 0, { is_warmup_period: true }),
      death(T0 + 640, 0, { user_steamid: '0', user_name: '机器人甲' }), death(T0 + 900, 0, { user_steamid: '0', user_name: '机器人乙' }),
    ]
    expect(openDemo(api(rows)).deaths.map((d) => d.victim)).toEqual(['p1', 'p3'])
  })
  it('自杀保留为击杀者等于自己', () => {
    const [d] = openDemo(api([start(T0), death(T0 + 640, 0, { attacker_steamid: ME, attacker_name: '甲' }), death(T0 + 900, 0)])).deaths
    expect(d).toMatchObject({ victim: 'p1', killer: 'p1' })
  })
  it('拒绝丢失精度的 64 位数字 ID，接受 bigint', () => {
    const lossy = (v: unknown) => [start(T0), death(T0 + 640, 0, { user_steamid: v }), death(T0 + 900, 0, { user_steamid: v })]
    expect(problem(() => openDemo(api(lossy(Number(ME)))))).toContain('丢失了精度')
    expect(openDemo(api(lossy(BigInt(ME)))).players[0]).toEqual({ id: 'p1', name: '甲' })
  })
  it.each([
    ['没有事件', () => openDemo(api([])), '没有读到死亡事件'],
    ['没有回合开始', () => openDemo(api([death(1, 0), death(900, 0)])), '没有回合开始'],
  ])('%s时说明原因', (_, fn, text) => {
    expect(problem(fn)).toContain(text)
  })
  it('把解析库错误翻译成可行动的说明并保留原文', () => {
    expect(explain(new Error('DemoEndsEarly("...")'))).toMatchObject({ message: expect.stringContaining('不完整'), detail: 'DemoEndsEarly("...")' })
    expect(explain('IllegalPathOp').message).toContain('更新的游戏版本')
    expect(explain(new Error('???')).message).toContain('中途出错')
  })
})

describe('按需读取片段', () => {
  it('死亡前 5 秒至后 2 秒，左右方向正确，没有眼高所以仅水平', () => {
    const a = api(standard())
    const index = openDemo(a)
    const clip = readClip(a, index, 'd1')
    expect(a.asked.at(-1)!.length).toBe(7 * HZ + 1)
    expect(clip.event.tMs).toBeCloseTo(10_000, 3)
    const r = createDrill(clip, clip.event.tMs - 1000, { fov: fovFromHorizontal(106), radiusDeg: 1, seed: 0 })
    expect(r).toMatchObject({ ok: true, horizontalOnly: true, drill: { upDeg: 0 } })
    if (r.ok) expect(r.drill.rightDeg).toBeCloseTo(45, 6)
  })
  it('不越过回合开始与下一回合', () => {
    const a = api([start(T0), death(T0 + 100, 0), start(T0 + 150), death(T0 + 900, 1)])
    readClip(a, openDemo(a), 'd1')
    const ticks = a.asked.at(-1)!
    expect([ticks[0], ticks.at(-1)]).toEqual([T0, T0 + 149])
  })
  it('缺坐标或存活状态的玩家不进入该帧，缺朝向则保留', () => {
    const a = api(standard(), {}, (r) => (r.steamid === FOE ? { ...r, X: null } : { ...r, yaw: undefined }))
    const clip = readClip(a, openDemo(a), 'd1')
    expect(clip.frames[0]!.players.map((p) => p.id)).toEqual(['p1'])
    expect(createDrill(clip, clip.event.tMs - 1000, { fov: fovFromHorizontal(106), radiusDeg: 1, seed: 0 })).toMatchObject({ reason: 'killer_missing' })
  })
  it('录像时间缺口保留下来，由取样规则拦截', () => {
    const a = api(standard(), {}, (r) => (Number(r.tick) > T0 + 540 && Number(r.tick) < T0 + 600 ? { ...r, tick: -1 } : r))
    const clip = readClip(a, openDemo(a), 'd1')
    expect(createDrill(clip, clip.event.tMs - 1000, { fov: fovFromHorizontal(106), radiusDeg: 1, seed: 0 })).toMatchObject({ reason: 'data_gap' })
  })
  it('没有轨迹或时间倒退时报错', () => {
    const a = api(standard())
    const index = openDemo(a)
    expect(problem(() => readClip({ ...a, ticks: () => [] }, index, 'd1'))).toContain('没有读到')
    const back = { ...a, ticks: (p: string[], t: number[]) => (a.ticks(p, t) as Row[]).map((r) => ({ ...r, game_time: -Number(r.tick) })) }
    expect(problem(() => readClip(back, index, 'd1'))).toContain('前后矛盾')
  })
})

describe('回放文件', () => {
  const clips = createExampleMatch().events.map((e) => e.clip)
  const gaps = (c: ReplayClip) => c.frames.slice(1).filter((f, i) => f.tMs - c.frames[i]!.tMs > MAX_SAMPLE_GAP_MS).length
  it('精简后仍可取样，原有缺口不增不减，角度几乎不变', () => {
    for (const c of clips) {
      const t = thinClip(c)
      expect(t.frames.length).toBeLessThan(c.frames.length / 2)
      expect(gaps(t)).toBe(gaps(c))
      expect(t.frames.at(-1)!.tick).toBe(c.frames.at(-1)!.tick)
    }
    const opts = { fov: fovFromHorizontal(106.26), radiusDeg: 1.2, seed: 1 }
    const at = (c: ReplayClip) => createDrill(c, c.event.tMs - 1000, opts)
    const [a, b] = [at(clips[0]!), at(thinClip(clips[0]!))]
    if (!a.ok || !b.ok) throw new Error('应当可用')
    expect(Math.abs(a.drill.rightDeg - b.drill.rightDeg)).toBeLessThan(1)
  })
  it('往返一致，拒绝未知字段与坏内容', () => {
    const file = { kind: 'roundlab-replay', version: 1, clips: clips.map(thinClip) }
    expect(parseReplayFile(JSON.stringify(file))).toEqual(file)
    expect(parseReplayFile('{')).toBeNull()
    expect(parseReplayFile(JSON.stringify({ ...file, path: '/home' }))).toBeNull()
    const named = structuredClone(file)
    ;(named.clips[0]!.frames[0]!.players[0] as Pose & { name?: string }).name = '甲'
    expect(parseReplayFile(JSON.stringify(named))).toBeNull()
  })
})
