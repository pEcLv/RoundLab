import { z } from 'zod'
import { replayClipSchema, type ReplayClip } from './schema'

/** 本地转换工具的输出，也用于把单个片段带到手机上看。只含局内短 ID，不含玩家名与账号 ID。 */
export const replayFileSchema = z.strictObject({
  kind: z.literal('roundlab-replay'),
  version: z.literal(1),
  clips: z.array(replayClipSchema).min(1).max(300),
})
export type ReplayFile = z.infer<typeof replayFileSchema>

export const MAX_REPLAY_FILE_BYTES = 64 * 2 ** 20

export const parseReplayFile = (text: string): ReplayFile | null => {
  try {
    const r = replayFileSchema.safeParse(JSON.parse(text))
    return r.success ? r.data : null
  } catch {
    return null
  }
}

export const serializeReplayFile = (clips: ReplayClip[]): string =>
  JSON.stringify({ kind: 'roundlab-replay', version: 1, clips } satisfies ReplayFile)

/** 精简片段的帧间隔。必须小于取样允许的 100 ms，否则精简后就不能生成练习。 */
const THIN_MS = 60
// 加 0 把 -0 变成 0
const round = (v: number, digits: number) => Number(v.toFixed(digits)) + 0

/** 降低帧率与小数位。原有的数据缺口会保留。 */
export const thinClip = (clip: ReplayClip): ReplayClip => {
  let last = -Infinity
  const frames = clip.frames.filter((f, i) => {
    const next = clip.frames[i + 1]
    // 缺口前的最后一帧必须保留，否则缺口会被放大。
    if (f.tMs - last < THIN_MS && next && next.tMs - last <= THIN_MS * 1.6) return false
    last = f.tMs
    return true
  })
  const vec = (v: [number, number, number]) => v.map((n) => round(n, 1)) as [number, number, number]
  return {
    ...clip,
    frames: frames.map((f) => ({
      tick: f.tick,
      tMs: round(f.tMs, 1),
      players: f.players.map((p) => ({
        id: p.id,
        alive: p.alive,
        pos: vec(p.pos),
        ...(p.eye && { eye: vec(p.eye) }),
        ...(p.yawDeg !== undefined && { yawDeg: round(p.yawDeg, 2) }),
        ...(p.pitchDeg !== undefined && { pitchDeg: round(p.pitchDeg, 2) }),
      })),
    })),
  }
}
