import { z } from 'zod'
import { DEFAULT_DEG_PER_COUNT } from '../domain/calibration'

/** 设置存在 localStorage，成绩见 history.ts。 */
const SETTINGS_KEY = 'roundlab.settings.v1'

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
