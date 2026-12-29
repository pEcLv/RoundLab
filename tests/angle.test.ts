import { describe, expect, it } from 'vitest'
import {
  aimOffset, angleBetween, applyMovement, fovFromHorizontal, horizontalToVerticalFov, isHit, isInView,
  verticalToHorizontalFov, wrap180,
} from '../src/domain/angle'

describe('角度换算', () => {
  it('wrap180 落在 [-180, 180)', () => {
    expect(wrap180(180)).toBe(-180)
    expect(wrap180(-180)).toBe(-180)
    expect(wrap180(358)).toBe(-2)
    expect(wrap180(-725)).toBe(-5)
  })
  it('正前方为零', () => {
    expect(aimOffset([0, 0, 0], [100, 0, 0], 0, 0)).toMatchObject({ rightDeg: 0, upDeg: 0 })
  })
  it('目标 (100,-100,0)、朝向零，得到右 45°', () => {
    expect(aimOffset([0, 0, 0], [100, -100, 0], 0, 0)!.rightDeg).toBeCloseTo(45, 9)
  })
  it('自身 179°、目标方向 -179°，得到左 2°', () => {
    const t = (-179 * Math.PI) / 180
    expect(aimOffset([0, 0, 0], [Math.cos(t), Math.sin(t), 0], 179, 0)!.rightDeg).toBeCloseTo(-2, 9)
  })
  it('同高且自身下看 5°，得到上 5°', () => {
    expect(aimOffset([0, 0, 64], [100, 0, 64], 0, 5)!.upDeg).toBeCloseTo(5, 9)
  })
  it('目标更高时向上为正', () => {
    expect(aimOffset([0, 0, 0], [100, 0, 100], 0, 0)!.upDeg).toBeCloseTo(45, 9)
  })
  it('水平重合返回 null', () => {
    expect(aimOffset([5, 5, 0], [5, 5, 90], 0, 0)).toBeNull()
  })
})

describe('命中与视场', () => {
  it('夹角不超过靶半径即命中', () => {
    expect(isHit({ right: 1, up: 0 }, { right: 0, up: 0 }, 1.0000001)).toBe(true)
    expect(isHit({ right: 1.01, up: 0 }, { right: 0, up: 0 }, 1)).toBe(false)
    expect(isHit({ right: 360, up: 0 }, { right: 0, up: 0 }, 0.01)).toBe(true)
  })
  it('抬高后同样的水平差对应更小的夹角', () => {
    expect(angleBetween({ right: 0, up: 60 }, { right: 10, up: 60 })).toBeCloseTo(5, 1)
  })
  it('FOV 按宽高比互换', () => {
    expect(horizontalToVerticalFov(90, 1)).toBeCloseTo(90, 9)
    // 4:3 下水平 90° 与 16:9 下水平约 106.26° 的垂直视场相同
    expect(horizontalToVerticalFov(90, 4 / 3)).toBeCloseTo(horizontalToVerticalFov(106.2602, 16 / 9), 3)
    expect(verticalToHorizontalFov(horizontalToVerticalFov(100, 16 / 9), 16 / 9)).toBeCloseTo(100, 9)
  })
  it('可见判断包含靶半径，背后不可见', () => {
    const fov = fovFromHorizontal(90)
    expect(isInView({ right: 43.9, up: 0 }, 1, fov)).toBe(true)
    expect(isInView({ right: 44.1, up: 0 }, 1, fov)).toBe(false)
    expect(isInView({ right: -44.1, up: 0 }, 1, fov)).toBe(false)
    expect(isInView({ right: 0, up: fov.v / 2 - 0.5 }, 1, fov)).toBe(false)
    expect(isInView({ right: 180, up: 0 }, 1, fov)).toBe(false)
  })
})

describe('鼠标增益', () => {
  it('拆成多少次事件结果都一样，与帧率无关', () => {
    let a = { right: 0, up: 0 }
    for (let i = 0; i < 100; i++) a = applyMovement(a, 3, -1, 0.04)
    const b = applyMovement({ right: 0, up: 0 }, 300, -100, 0.04)
    expect(a.right).toBeCloseTo(b.right, 9)
    expect(a.up).toBeCloseTo(b.up, 9)
    expect(b).toEqual({ right: 12, up: 4 })
  })
  it('俯仰有上下限', () => {
    expect(applyMovement({ right: 0, up: 0 }, 0, -99999, 0.04).up).toBe(89)
  })
})
