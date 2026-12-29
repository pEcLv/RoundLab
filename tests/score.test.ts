import { describe, expect, it } from 'vitest'
import { gainFromTurn, verifyTurn } from '../src/domain/calibration'
import type { Drill } from '../src/domain/schema'
import { angleKey, compareAngle, median, summarizeAngle, summarizeWarmup, warmupKey, type Trial } from '../src/domain/score'

const hit = (timeMs: number): Trial => ({ outcome: 'hit', timeMs, errRight: 0, errUp: 0 })
const miss = (errRight: number, errUp: number): Trial => ({ outcome: 'miss', timeMs: 100, errRight, errUp })

describe('计分', () => {
  it('固定样例：60% 与 350 ms', () => {
    const s = summarizeAngle([
      ...[200, 250, 300, 400, 450, 500].map(hit), miss(3, 0), miss(3, -3), miss(3, 0), { outcome: 'timeout' },
    ])
    expect(s).toMatchObject({ trials: 10, hits: 6, misses: 3, timeouts: 1, hitRate: 0.6, medianHitMs: 350 })
    // 脱靶耗时 100 ms 不进入中位数，超时不进入偏差
    expect(s.biasRight).toBeCloseTo(1)
    expect(s.biasUp).toBeCloseTo(-1 / 3)
  })
  it('没有命中时中位数为 null，全部超时时偏差为 null', () => {
    expect(summarizeAngle([miss(1, 1)]).medianHitMs).toBeNull()
    expect(summarizeAngle([{ outcome: 'timeout' }])).toMatchObject({ biasRight: null, biasUp: null })
  })
  it('中位数支持奇数样本且不改动输入', () => {
    const v = [3, 1, 2]
    expect(median(v)).toBe(2)
    expect(v).toEqual([3, 1, 2])
  })
  it('热身未开枪时准确率为 null', () => {
    expect(summarizeWarmup(0, 0).accuracy).toBeNull()
    expect(summarizeWarmup(4, 3).accuracy).toBe(0.75)
  })
})

describe('成绩匹配与对比', () => {
  const drill: Drill = { version: 1, mode: 'angle', rightDeg: 12, upDeg: 2, radiusDeg: 1.2, seed: 1, trials: 10, timeoutMs: 2000 }
  const c = { degPerCount: 0.04, hFovDeg: 106.26, input: 'raw' as const }
  it('种子不同仍可比，角度、校准、FOV、输入方式不同则分开', () => {
    const base = angleKey(drill, c)
    expect(angleKey({ ...drill, seed: 2 }, c)).toBe(base)
    expect(angleKey({ ...drill, rightDeg: 13 }, c)).not.toBe(base)
    expect(angleKey({ ...drill, radiusDeg: 2 }, c)).not.toBe(base)
    expect(angleKey(drill, { ...c, degPerCount: 0.05 })).not.toBe(base)
    expect(angleKey(drill, { ...c, hFovDeg: 90 })).not.toBe(base)
    expect(angleKey(drill, { ...c, input: 'adjusted' })).not.toBe(base)
    expect(warmupKey(1, c)).not.toBe(warmupKey(2, c))
  })
  it('更快但准确率下降不说成全面进步', () => {
    const prev = summarizeAngle([hit(400), hit(400)])
    const now = summarizeAngle([hit(200), miss(1, 0)])
    const r = compareAngle(prev, now)
    expect(r).toMatchObject({ rateDelta: -0.5, timeDelta: -200 })
    expect(r.verdict).toContain('不算全面进步')
  })
  it('任一方没有命中时不比较耗时', () => {
    expect(compareAngle(summarizeAngle([miss(1, 0)]), summarizeAngle([hit(200)])).timeDelta).toBeNull()
  })
})

describe('转身校准', () => {
  it('按累计位移绝对值计算，方向无关', () => {
    expect(gainFromTurn(9000)).toEqual({ ok: true, degPerCount: 0.04 })
    expect(gainFromTurn(-9000)).toEqual({ ok: true, degPerCount: 0.04 })
  })
  it.each([0, 50, Number.NaN, Infinity])('拒绝无效位移 %s', (v) => {
    expect(gainFromTurn(v).ok).toBe(false)
  })
  it('第二次划动误差 5% 以内通过', () => {
    expect(verifyTurn(0.04, -9300)).toMatchObject({ ok: true })
    expect(verifyTurn(0.04, 9600).ok).toBe(false)
    expect(verifyTurn(0.04, 0).ok).toBe(false)
  })
})
