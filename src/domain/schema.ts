import { z } from 'zod'

// zod 4 的 z.number() 会拒绝 NaN 与 ±Infinity。
/** 起源引擎地图坐标在 ±16384 内。设上限是为了不让伪造文件拖垮画网格的循环。 */
const coord = z.number().min(-100_000).max(100_000)
const vec3 = z.tuple([coord, coord, coord])

export const poseSchema = z.strictObject({
  id: z.string().min(1),
  alive: z.boolean(),
  pos: vec3,
  eye: vec3.optional(),
  yawDeg: z.number().optional(),
  pitchDeg: z.number().optional(),
})

export const frameSchema = z.strictObject({
  tick: z.int().nonnegative(),
  tMs: z.number(),
  players: z.array(poseSchema),
})

export const replayClipSchema = z
  .strictObject({
    version: z.literal(1),
    map: z.string().min(1),
    round: z.int().positive(),
    event: z.strictObject({
      tick: z.int().nonnegative(),
      tMs: z.number(),
      victim: z.string().min(1),
      killer: z.string().min(1).nullable(),
    }),
    frames: z.array(frameSchema).min(1),
  })
  .superRefine((clip, ctx) => {
    for (let i = 1; i < clip.frames.length; i++) {
      if (clip.frames[i]!.tMs < clip.frames[i - 1]!.tMs) {
        ctx.addIssue({ code: 'custom', path: ['frames', i, 'tMs'], message: '帧时间倒退' })
        return
      }
    }
  })

export const drillSchema = z.strictObject({
  version: z.literal(1),
  mode: z.literal('angle'),
  rightDeg: z.number().min(-180).max(180),
  upDeg: z.number().min(-90).max(90),
  radiusDeg: z.number().positive().max(10),
  seed: z.int().nonnegative().max(0xffffffff),
  trials: z.literal(10),
  timeoutMs: z.literal(2000),
})

export type Vec3 = z.infer<typeof vec3>
export type Pose = z.infer<typeof poseSchema>
export type Frame = z.infer<typeof frameSchema>
export type ReplayClip = z.infer<typeof replayClipSchema>
export type Drill = z.infer<typeof drillSchema>
