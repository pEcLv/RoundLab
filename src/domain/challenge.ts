import { isInView, type Fov } from './angle'
import { drillSchema, type Drill } from './schema'

export const MAX_CHALLENGE_BYTES = 16 * 1024

/** 角度保留两位小数，与成绩匹配使用的精度一致。只写出 Drill 白名单内的字段。 */
export const exportChallenge = (d: Drill): string =>
  JSON.stringify(
    {
      version: d.version,
      mode: d.mode,
      rightDeg: Number(d.rightDeg.toFixed(2)),
      upDeg: Number(d.upDeg.toFixed(2)),
      radiusDeg: d.radiusDeg,
      seed: d.seed,
      trials: d.trials,
      timeoutMs: d.timeoutMs,
    } satisfies Drill,
    null,
    2,
  )

export type ChallengeResult = { ok: true; drill: Drill } | { ok: false; message: string }

/** 严格校验。未知字段直接拒绝，不做删减后接受。 */
export const importChallenge = (text: string, fov: Fov): ChallengeResult => {
  if (new TextEncoder().encode(text).byteLength > MAX_CHALLENGE_BYTES) return { ok: false, message: '内容超过 16 KB，不是挑战文件。' }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, message: '内容不是有效的 JSON。' }
  }
  const parsed = drillSchema.safeParse(value)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!
    if (issue.code === 'unrecognized_keys') return { ok: false, message: '文件里有挑战文件不该有的字段，已拒绝。' }
    if (issue.path[0] === 'version') return { ok: false, message: '挑战文件的版本不受支持。' }
    return { ok: false, message: issue.path.length ? `字段 ${String(issue.path[0])} 缺失或超出范围。` : '内容不是挑战文件。' }
  }
  const { data: drill } = parsed
  if (!isInView({ right: drill.rightDeg, up: drill.upDeg }, drill.radiusDeg, fov))
    return { ok: false, message: '按你现在的 FOV，这个目标在画面之外。可以在设置里调大 FOV 后再试。' }
  return { ok: true, drill }
}
