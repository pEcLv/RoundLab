import { describe, expect, it } from 'vitest'
import { angleBetween } from '../src/domain/angle'
import type { Drill } from '../src/domain/schema'
import { AngleSession, DELAY_MAX_MS, DELAY_MIN_MS, FEEDBACK_MS, WarmupSession, WARMUP_MS } from '../src/domain/session'

const drill: Drill = { version: 1, mode: 'angle', rightDeg: 12, upDeg: 2, radiusDeg: 1.2, seed: 7, trials: 10, timeoutMs: 2000 }
const on = { right: 12, up: 2 }
const off = { right: 15, up: 2 }

/** 以 1 ms 步进到亮靶，返回亮靶时刻。 */
const light = (s: AngleSession, from: number): number => {
  let t = from
  while (s.phase !== 'live') s.tick(++t)
  return t
}

describe('角度训练', () => {
  it('等待 400–1000 ms 后亮靶，期间锁定视角', () => {
    const s = new AngleSession(drill)
    s.start(0)
    expect(s.aimLocked).toBe(true)
    expect(s.target).toBeNull()
    const t = light(s, 0)
    expect(t).toBeGreaterThanOrEqual(DELAY_MIN_MS)
    expect(t).toBeLessThanOrEqual(DELAY_MAX_MS + 1)
    expect(s.aimLocked).toBe(false)
  })
  it('走完 6 命中、3 脱靶、1 超时', () => {
    const s = new AngleSession(drill)
    let t = 0
    s.start(t)
    for (const [i, ms] of [200, 250, 300, 400, 450, 500, 90, 90, 90, null].entries()) {
      t = light(s, t)
      if (ms === null) t += 2000
      else {
        t += ms
        s.press(t, i < 6 ? on : off)
        s.release()
      }
      s.tick(t)
      expect(s.phase).toBe('feedback')
      t += FEEDBACK_MS
      s.tick(t)
    }
    expect(s.phase).toBe('done')
    expect(s.resets).toBe(10)
    expect(s.summary()).toMatchObject({ hits: 6, misses: 3, timeouts: 1, hitRate: 0.6, medianHitMs: 350 })
  })
  it('提前点击不计分，且要松开后才能再开枪', () => {
    const s = new AngleSession(drill)
    s.start(0)
    s.press(10, on)
    expect(s.early).toBe(true)
    const t = light(s, 10)
    s.press(t + 5, on)
    expect(s.trials).toHaveLength(0)
    s.release()
    s.press(t + 20, on)
    expect(s.trials).toHaveLength(1)
  })
  it('点击发生在亮靶之前但晚一步送达，仍算提前', () => {
    const s = new AngleSession(drill)
    s.start(0)
    const t = light(s, 0)
    s.press(t - 0.5, on)
    expect(s.trials).toHaveLength(0)
    expect(s.early).toBe(true)
  })
  it('每次只计首发', () => {
    const s = new AngleSession(drill)
    s.start(0)
    const t = light(s, 0)
    s.press(t + 100, off)
    s.release()
    s.press(t + 200, on)
    expect(s.trials).toHaveLength(1)
    expect(s.trials[0]).toMatchObject({ outcome: 'miss', timeMs: 100, errRight: 3 })
  })
  it('恰好 2 秒的点击算超时', () => {
    const s = new AngleSession(drill)
    s.start(0)
    const t = light(s, 0)
    s.press(t + 2000, on)
    expect(s.trials).toEqual([{ outcome: 'timeout' }])
  })
  it('暂停作废当前次并重开，不重复计已出结果的一次', () => {
    const s = new AngleSession(drill)
    s.start(0)
    let t = light(s, 0)
    s.pause(t + 100)
    expect(s.phase).toBe('paused')
    s.tick(t + 9000)
    expect(s.trials).toHaveLength(0)
    s.resume(t + 9000)
    expect(s.phase).toBe('waiting')
    t = light(s, t + 9000)
    s.press(t + 100, on)
    s.pause(t + 150)
    s.resume(t + 200)
    expect(s.trials).toHaveLength(1)
    expect(s.phase).toBe('waiting')
  })
})

describe('60 秒热身', () => {
  it('命中换靶，脱靶不换，统计命中与开枪', () => {
    const s = new WarmupSession(3)
    s.start(0)
    const first = s.target!
    s.press(100, { right: first.right + 5, up: first.up })
    s.release()
    expect(s.target).toEqual(first)
    s.press(200, first)
    s.release()
    expect(s.target).not.toEqual(first)
    expect(s.summary()).toEqual({ mode: 'warmup', shots: 2, hits: 1, accuracy: 0.5 })
  })
  it('相同种子给出相同靶位，且相邻靶不会太近', () => {
    const run = (seed: number) => {
      const s = new WarmupSession(seed)
      s.start(0)
      return Array.from({ length: 50 }, (_, i) => {
        const t = s.target!
        s.press(i + 1, t)
        s.release()
        return t
      })
    }
    const a = run(42)
    expect(run(42)).toEqual(a)
    expect(run(43)).not.toEqual(a)
    for (let i = 1; i < a.length; i++) expect(angleBetween(a[i - 1]!, a[i]!)).toBeGreaterThanOrEqual(8)
  })
  it('暂停不消耗时间，时间到后不再计枪', () => {
    const s = new WarmupSession(3)
    s.start(0)
    s.pause(10_000)
    const kept = s.target
    expect(kept).toBeNull()
    s.resume(500_000)
    expect(s.remainingMs(500_000)).toBe(WARMUP_MS - 10_000)
    s.tick(549_999)
    expect(s.phase).toBe('live')
    s.press(550_000, s.target!)
    expect(s.phase).toBe('done')
    expect(s.shots).toBe(0)
  })
})
