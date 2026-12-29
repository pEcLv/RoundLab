import { z } from 'zod'
import { DEFAULT_DEG_PER_COUNT } from '../domain/calibration'
import type { Summary } from '../domain/score'

/** M1 只存设置与成绩摘要。不写入回合、玩家、时间点或任何录像内容。 */
const SETTINGS_KEY = 'roundlab.settings.v1'
const RESULTS_KEY = 'roundlab.results.v1'
const MAX_RESULTS = 100

export const CROSSHAIR_COLORS = ['#7dffb2', '#fff36b', '#6be7ff', '#ffffff'] as const

const settingsSchema = z.strictObject({
  degPerCount: z.number().positive().max(2),
  calibrated: z.boolean(),
  hFovDeg: z.number().min(60).max(130),
  radiusDeg: z.number().min(0.5).max(4),
  crosshair: z.strictObject({
    color: z.enum(CROSSHAIR_COLORS),
    size: z.number().min(2).max(20),
    gap: z.number().min(0).max(12),
    thickness: z.number().min(1).max(5),
  }),
})
export type Settings = z.infer<typeof settingsSchema>

export const DEFAULT_SETTINGS: Settings = {
  degPerCount: DEFAULT_DEG_PER_COUNT,
  calibrated: false,
  hFovDeg: 106.26,
  radiusDeg: 1.2,
  crosshair: { color: '#7dffb2', size: 7, gap: 3, thickness: 2 },
}

const summarySchema: z.ZodType<Summary> = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('angle'),
    trials: z.number(),
    hits: z.number(),
    misses: z.number(),
    timeouts: z.number(),
    hitRate: z.number(),
    medianHitMs: z.number().nullable(),
    biasRight: z.number().nullable(),
    biasUp: z.number().nullable(),
  }),
  z.strictObject({ mode: z.literal('warmup'), shots: z.number(), hits: z.number(), accuracy: z.number().nullable() }),
])
const resultSchema = z.strictObject({ key: z.string(), at: z.number(), summary: summarySchema })
export type StoredResult = z.infer<typeof resultSchema>

// 隐私模式或配额已满时存取会抛错，此时退化为仅本次有效。
const read = <T>(key: string, schema: z.ZodType<T>, fallback: T): T => {
  try {
    const parsed = schema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'))
    return parsed.success ? parsed.data : fallback
  } catch {
    return fallback
  }
}
const write = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* 见上 */
  }
}

export const loadSettings = (): Settings => read(SETTINGS_KEY, settingsSchema, DEFAULT_SETTINGS)
export const saveSettings = (s: Settings): void => write(SETTINGS_KEY, s)

const loadResults = (): StoredResult[] => read(RESULTS_KEY, z.array(resultSchema), [])
export const countResults = (): number => loadResults().length
export const clearResults = (): void => write(RESULTS_KEY, [])

/** 存入新成绩，返回同条件下的上一次成绩。 */
export const saveResult = (key: string, summary: Summary): Summary | null => {
  const all = loadResults()
  const prev = all.findLast((r) => r.key === key)
  write(RESULTS_KEY, [...all, { key, at: Date.now(), summary }].slice(-MAX_RESULTS))
  return prev?.summary ?? null
}
