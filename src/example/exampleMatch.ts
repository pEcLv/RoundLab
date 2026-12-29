import { RAD } from '../domain/angle'
import { cutFrames, CLIP_AFTER_MS, CLIP_BEFORE_MS } from '../domain/sample'
import type { Frame, Pose, ReplayClip, Vec3 } from '../domain/schema'
import type { ReplayMatch } from '../review/match'

/**
 * 全部坐标与事件由本文件合成，不取自任何真实比赛或游戏地图。
 * 轨迹先给出想要的瞄准偏差，再反推朝向，界面上的角度仍由 domain 重新计算。
 */

const HZ = 64
const EYE = 64
const EYE_LOW = 46

type Key = [ms: number, ...values: number[]]

/** 按关键帧线性取值，ms 相对死亡时刻。 */
const track = (keys: Key[], ms: number): number[] => {
  const first = keys[0]!
  if (ms <= first[0]) return first.slice(1)
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!
    const b = keys[i]!
    if (ms <= b[0]) {
      const k = (ms - a[0]) / (b[0] - a[0])
      return a.slice(1).map((v, j) => v + (b[j + 1]! - v) * k)
    }
  }
  return keys[keys.length - 1]!.slice(1)
}

type Script = {
  id: string
  note: string
  round: number
  eventMs: number
  roundEndMs?: number
  victim: string
  killer: string | null
  /** 每名玩家的 x、y、脚底高度。 */
  paths: Record<string, Key[]>
  /** 死者相对击杀者的瞄准偏差：右、上。 */
  aim?: Key[]
  /** 其他玩家的固定朝向，缺省朝向死者。 */
  yaw?: Record<string, number>
  crouched?: string[]
  /** 相对死亡时刻的数据缺口。 */
  gap?: [number, number]
}

const bearing = (a: Vec3, b: Vec3) => {
  const x = b[0] - a[0]
  const y = b[1] - a[1]
  const h = Math.hypot(x, y)
  return { yaw: Math.atan2(y, x) / RAD, elev: h > 0 ? Math.atan2(b[2] - a[2], h) / RAD : 0 }
}

type ExampleEvent = ReplayMatch['events'][number] & { note: string; clip: ReplayClip }
export type ExampleMatch = Omit<ReplayMatch, 'events'> & { events: ExampleEvent[] }

const build = (s: Script): ExampleEvent => {
  const baseTick = s.round * 10_000
  const toTick = (ms: number) => baseTick + Math.round((ms * HZ) / 1000)
  const frames: Frame[] = []
  const from = Math.ceil(((s.eventMs - CLIP_BEFORE_MS - 500) * HZ) / 1000)
  const to = Math.floor(((s.eventMs + CLIP_AFTER_MS + 500) * HZ) / 1000)

  for (let i = from; i <= to; i++) {
    const tMs = (i * 1000) / HZ
    const rel = tMs - s.eventMs
    if (s.gap && rel > s.gap[0] && rel < s.gap[1]) continue
    const spots = Object.fromEntries(
      Object.entries(s.paths).map(([id, keys]) => {
        const [x, y, z] = track(keys, Math.min(rel, id === s.victim ? 0 : Infinity)) as Vec3
        const eye: Vec3 = [x, y, z + (s.crouched?.includes(id) ? EYE_LOW : EYE)]
        return [id, { pos: [x, y, z] as Vec3, eye }]
      }),
    )
    const players: Pose[] = Object.entries(spots).map(([id, { pos, eye }]) => {
      const isVictim = id === s.victim
      const refId = isVictim ? s.killer : s.victim
      const look = refId ? bearing(eye, spots[refId]!.eye) : { yaw: 0, elev: 0 }
      let yawDeg = s.yaw?.[id] ?? look.yaw
      let pitchDeg = s.yaw?.[id] === undefined ? -look.elev : 0
      if (isVictim && s.aim) {
        const [right, up] = track(s.aim, Math.min(rel, 0)) as [number, number]
        yawDeg = look.yaw + right
        pitchDeg = up - look.elev
      }
      return { id, alive: !(isVictim && rel >= 0), pos, eye, yawDeg, pitchDeg }
    })
    frames.push({ tick: toTick(tMs), tMs, players })
  }

  return {
    id: s.id,
    round: s.round,
    victim: s.victim,
    killer: s.killer,
    note: s.note,
    clip: {
      version: 1,
      map: '原创示例场',
      round: s.round,
      event: { tick: toTick(s.eventMs), tMs: s.eventMs, victim: s.victim, killer: s.killer },
      frames: cutFrames(frames, s.eventMs, 0, s.roundEndMs ?? 115_000),
    },
  }
}

export const createExampleMatch = (): ExampleMatch => ({
  source: 'example',
  title: '示例局',
  players: [
    { id: 'p1', name: '青石' },
    { id: 'p2', name: '白桦' },
    { id: 'p3', name: '赤陶' },
    { id: 'p4', name: '砂岩' },
  ],
  events: [
    build({
      id: 'e1',
      note: '右侧小角度转枪',
      round: 2,
      eventMs: 41_300,
      victim: 'p1',
      killer: 'p3',
      paths: {
        p1: [[-5000, -620, -180, 0], [-1600, -140, -60, 0], [0, -40, -30, 0]],
        p2: [[-5000, -760, 120, 0], [0, -360, 220, 0], [2000, -200, 200, 0]],
        p3: [[-5000, 700, -420, 0], [-1200, 560, -210, 0], [2000, 540, -180, 0]],
        p4: [[-5000, 640, 380, 0], [2000, 420, 260, 0]],
      },
      aim: [[-5000, 34, 1], [-1800, 21, 3], [-1000, 12, 2], [-350, 5, 1], [0, 1.6, 0.4]],
      yaw: { p2: 10, p4: 190 },
    }),
    build({
      id: 'e2',
      note: '对手在高处，向左转',
      round: 3,
      eventMs: 63_750,
      victim: 'p2',
      killer: 'p4',
      paths: {
        p1: [[-5000, -500, -360, 0], [2000, -260, -300, 0]],
        p2: [[-5000, -420, 60, 0], [-900, 20, 40, 0], [0, 60, 40, 0]],
        p3: [[-5000, 760, -260, 0], [2000, 500, -340, 0]],
        p4: [[-5000, 520, 520, 128], [-1500, 430, 380, 128], [2000, 420, 360, 128]],
      },
      aim: [[-5000, -52, 2], [-1000, -27, 6], [-300, -9, 2], [0, -2, 0.5]],
      yaw: { p1: 0, p3: 180 },
      crouched: ['p4'],
    }),
    build({
      id: 'e3',
      note: '死亡前约 1 秒有数据缺口',
      round: 5,
      eventMs: 28_400,
      victim: 'p1',
      killer: 'p4',
      paths: {
        p1: [[-5000, 80, -520, 0], [0, 140, -120, 0]],
        p2: [[-5000, -640, -40, 0], [2000, -420, 80, 0]],
        p3: [[-5000, 780, 40, 0], [2000, 620, 120, 0]],
        p4: [[-5000, 360, 620, 0], [-800, 260, 420, 0], [2000, 240, 400, 0]],
      },
      aim: [[-5000, -30, 0], [-1500, -18, -2], [-600, -10, -1], [0, -1.5, 0]],
      yaw: { p2: 0, p3: 200 },
      gap: [-1400, -650],
    }),
    build({
      id: 'e4',
      note: '坠落，没有击杀者',
      round: 6,
      eventMs: 52_000,
      victim: 'p1',
      killer: null,
      paths: {
        p1: [[-5000, -300, 260, 192], [-600, 120, 300, 192], [0, 170, 306, 0]],
        p2: [[-5000, -560, 60, 0], [2000, -300, 120, 0]],
        p3: [[-5000, 720, -160, 0], [2000, 480, -60, 0]],
        p4: [[-5000, 660, 300, 0], [2000, 520, 240, 0]],
      },
      yaw: { p1: 6, p2: 20, p3: 170, p4: 185 },
    }),
    build({
      id: 'e5',
      note: '开局 3.2 秒，对手起初在画面外',
      round: 8,
      eventMs: 3_200,
      victim: 'p2',
      killer: 'p3',
      paths: {
        p1: [[-3200, -700, -200, 0], [2000, -380, -120, 0]],
        p2: [[-3200, -660, 100, 0], [0, -240, 160, 0]],
        p3: [[-3200, -40, -560, 0], [-900, -120, -300, 0], [2000, -140, -260, 0]],
        p4: [[-3200, 740, 200, 0], [2000, 420, 120, 0]],
      },
      aim: [[-3200, 96, 0], [-900, 78, 0], [-350, 24, 2], [0, 3, 0.5]],
      yaw: { p1: 10, p4: 180 },
    }),
  ],
})
