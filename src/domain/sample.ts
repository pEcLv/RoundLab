import { aimOffset, isInView, type Fov } from './angle'
import type { Drill, Frame, ReplayClip } from './schema'

export const CLIP_BEFORE_MS = 5000
export const CLIP_AFTER_MS = 2000
export const DEFAULT_LEAD_MS = 1000
export const MAX_SAMPLE_GAP_MS = 100

/** 保留事件前 5 秒至后 2 秒，并按回合边界截断。 */
export const cutFrames = (frames: Frame[], eventMs: number, roundStartMs: number, roundEndMs: number): Frame[] => {
  const from = Math.max(eventMs - CLIP_BEFORE_MS, roundStartMs)
  const to = Math.min(eventMs + CLIP_AFTER_MS, roundEndMs)
  return frames.filter((f) => f.tMs >= from && f.tMs <= to)
}

/** 不晚于 tMs 的最近帧。时间相同的重复帧取最后一条。没有则返回 null。 */
export const frameAt = (frames: Frame[], tMs: number): Frame | null => {
  let lo = 0
  let hi = frames.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (frames[mid]!.tMs <= tMs) lo = mid + 1
    else hi = mid
  }
  return frames[lo - 1] ?? null
}

export const REASONS = {
  no_killer: '这次死亡没有击杀者（环境伤害），没有可瞄准的参考点。',
  suicide: '这次死亡由玩家自己造成，没有可瞄准的参考点。',
  outside_round: '所选时间不在本回合的片段内，请把时间轴拖回片段中。',
  data_gap: '所选时间附近缺少超过 100 毫秒的数据，请换一个时间点。',
  player_dead: '所选时间玩家已经死亡，请选死亡之前的时间。',
  player_missing: '所选时间没有该玩家的位置数据。',
  killer_missing: '所选时间没有击杀者的位置数据。',
  killer_dead: '所选时间击杀者已经死亡（例如死后燃烧弹才造成伤害），没有可瞄准的对手。请选更早的时间。',
  no_yaw: '所选时间没有该玩家的水平朝向，算不出角度。',
  overlap: '双方水平位置几乎重合，水平角度没有意义。',
  bad_number: '这一帧的坐标或角度不是有效数值。',
  out_of_view: '目标在当时的画面之外。请换一个时间点，或检查设置里的 FOV。',
} as const

export type ReasonCode = keyof typeof REASONS

export type DrillResult =
  | { ok: true; drill: Drill; horizontalOnly: boolean; frameMs: number; distance: number }
  | { ok: false; reason: ReasonCode; rightDeg?: number; upDeg?: number }

export type DrillOptions = { fov: Fov; radiusDeg: number; seed: number }

/** 从死亡片段生成转枪练习。训练对象固定为死者，参考点为击杀者眼位。 */
export const createDrill = (clip: ReplayClip, tMs: number, opts: DrillOptions): DrillResult => {
  const { victim, killer } = clip.event
  if (killer === null) return { ok: false, reason: 'no_killer' }
  if (killer === victim) return { ok: false, reason: 'suicide' }
  if (!Number.isFinite(tMs)) return { ok: false, reason: 'bad_number' }

  const last = clip.frames[clip.frames.length - 1]
  const frame = frameAt(clip.frames, tMs)
  if (!frame || !last || (frame === last && tMs > last.tMs + MAX_SAMPLE_GAP_MS))
    return { ok: false, reason: 'outside_round' }
  if (tMs >= clip.event.tMs) return { ok: false, reason: 'player_dead' }
  if (tMs - frame.tMs > MAX_SAMPLE_GAP_MS) return { ok: false, reason: 'data_gap' }

  const me = frame.players.find((p) => p.id === victim)
  const foe = frame.players.find((p) => p.id === killer)
  if (!me) return { ok: false, reason: 'player_missing' }
  if (!me.alive) return { ok: false, reason: 'player_dead' }
  if (!foe) return { ok: false, reason: 'killer_missing' }
  if (!foe.alive) return { ok: false, reason: 'killer_dead' }
  if (me.yawDeg === undefined) return { ok: false, reason: 'no_yaw' }

  // 眼高或俯仰不全时退回双方位置，只练水平方向。
  const full = me.eye && foe.eye && me.pitchDeg !== undefined
  const from = full ? me.eye! : me.pos
  const to = full ? foe.eye! : foe.pos
  const pitch = full ? me.pitchDeg! : 0
  if (![...from, ...to, me.yawDeg, pitch].every(Number.isFinite)) return { ok: false, reason: 'bad_number' }

  const offset = aimOffset(from, to, me.yawDeg, pitch)
  if (!offset) return { ok: false, reason: 'overlap' }
  const rightDeg = offset.rightDeg
  const upDeg = full ? offset.upDeg : 0
  if (Math.abs(upDeg) > 90 || !isInView({ right: rightDeg, up: upDeg }, opts.radiusDeg, opts.fov))
    return { ok: false, reason: 'out_of_view', rightDeg, upDeg }

  return {
    ok: true,
    horizontalOnly: !full,
    frameMs: frame.tMs,
    distance: offset.distance,
    drill: {
      version: 1,
      mode: 'angle',
      rightDeg,
      upDeg,
      radiusDeg: opts.radiusDeg,
      seed: opts.seed,
      trials: 10,
      timeoutMs: 2000,
    },
  }
}
