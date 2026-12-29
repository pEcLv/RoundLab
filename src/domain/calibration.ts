/** 少于这个计数时，一两个计数的抖动就会明显改变增益，视为没有真正划动。 */
export const MIN_COUNTS = 200
export const VERIFY_TOLERANCE = 0.05

/** 默认增益仅用于校准前试玩：约 9000 个计数转一圈。 */
export const DEFAULT_DEG_PER_COUNT = 0.04

export type GainResult = { ok: true; degPerCount: number } | { ok: false; message: string }

/** 增益 = 360° / 累计水平位移的绝对值。 */
export const gainFromTurn = (netDx: number): GainResult => {
  const counts = Math.abs(netDx)
  if (!Number.isFinite(counts) || counts === 0)
    return { ok: false, message: '没有收到水平位移。请朝一个方向划完一整圈的距离再结束。' }
  if (counts < MIN_COUNTS) return { ok: false, message: '位移太小，不像一次完整转身。请重新划一次。' }
  return { ok: true, degPerCount: 360 / counts }
}

/** 用第二次划动核验：按已得增益，这次应当接近 360°。 */
export const verifyTurn = (degPerCount: number, netDx: number): { ok: boolean; degrees: number; error: number } => {
  const degrees = Math.abs(netDx) * degPerCount
  const error = Math.abs(degrees - 360) / 360
  return { ok: Number.isFinite(error) && error <= VERIFY_TOLERANCE, degrees, error }
}
