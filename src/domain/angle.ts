import type { Vec3 } from './schema'

export const RAD = Math.PI / 180

export const wrap180 = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180

/** 右为正、上为正的瞄准方向，单位为度。 */
export type Aim = { right: number; up: number }

/** 可见视场，单位为度，均为全角。 */
export type Fov = { h: number; v: number }

/** 训练画面固定 16:9，设置里的水平 FOV 就是画面实际的水平 FOV。 */
export const VIEW_ASPECT = 16 / 9

export const horizontalToVerticalFov = (hDeg: number, aspect: number): number =>
  (2 * Math.atan(Math.tan((hDeg * RAD) / 2) / aspect)) / RAD

export const verticalToHorizontalFov = (vDeg: number, aspect: number): number =>
  (2 * Math.atan(Math.tan((vDeg * RAD) / 2) * aspect)) / RAD

export const fovFromHorizontal = (h: number): Fov => ({ h, v: horizontalToVerticalFov(h, VIEW_ASPECT) })

/** 单位方向向量，分量依次为 [右, 上, 前]。 */
export const direction = ({ right, up }: Aim): Vec3 => {
  const r = right * RAD
  const u = up * RAD
  return [Math.cos(u) * Math.sin(r), Math.sin(u), Math.cos(u) * Math.cos(r)]
}

/** 两个方向的夹角。用 atan2(|a×b|, a·b)，小角度下比 acos 稳定。 */
export const angleBetween = (a: Aim, b: Aim): number => {
  const [ax, ay, az] = direction(a)
  const [bx, by, bz] = direction(b)
  const cross = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx)
  return Math.atan2(cross, ax * bx + ay * by + az * bz) / RAD
}

export const isHit = (aim: Aim, target: Aim, radiusDeg: number): boolean => angleBetween(aim, target) <= radiusDeg

/** 复位朝向下，整个靶（含半径）是否都在画面内。用靶心到四个视锥面的夹角判断。 */
export const isInView = (target: Aim, radiusDeg: number, fov: Fov): boolean => {
  const [x, y, z] = direction(target)
  const h = (fov.h / 2) * RAD
  const v = (fov.v / 2) * RAD
  const margin = Math.sin(radiusDeg * RAD)
  return (
    z > 0 &&
    z * Math.sin(h) - Math.abs(x) * Math.cos(h) >= margin &&
    z * Math.sin(v) - Math.abs(y) * Math.cos(v) >= margin
  )
}

export const PITCH_LIMIT = 89

/** 鼠标位移乘每单位角度。位移本身已是累计量，这里不能再乘帧间隔。 */
export const applyMovement = (aim: Aim, dx: number, dy: number, degPerCount: number): Aim => ({
  right: aim.right + dx * degPerCount,
  up: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, aim.up - dy * degPerCount)),
})

export type AimOffset = { rightDeg: number; upDeg: number; distance: number }

/**
 * 坐标约定：Z 向上，yaw 从 +X 朝 +Y 左转为正，pitch 向下为正。
 * 水平距离接近零时没有可用的水平方向，返回 null。
 */
export const aimOffset = (from: Vec3, to: Vec3, yawDeg: number, pitchDeg: number): AimOffset | null => {
  const x = to[0] - from[0]
  const y = to[1] - from[1]
  const z = to[2] - from[2]
  const h = Math.hypot(x, y)
  if (!(h > 1e-3)) return null
  return {
    rightDeg: wrap180(yawDeg - Math.atan2(y, x) / RAD),
    upDeg: Math.atan2(z, h) / RAD + pitchDeg,
    distance: Math.hypot(h, z),
  }
}
