import { describe, expect, test } from 'vitest'
import { AngleSession } from '../src/domain/session'
import { createDrill } from '../src/domain/sample'
import { fovFromHorizontal } from '../src/domain/angle'
import { parseReplayFile, serializeReplayFile } from '../src/domain/replayFile'
import type { Drill, ReplayClip } from '../src/domain/schema'
import { explain } from '../src/parser/demo'

/** 独立审查发现的问题，各留一条回归测试。 */
const drill: Drill = { version: 1, mode: 'angle', rightDeg: 50, upDeg: 0, radiusDeg: 2, seed: 1, trials: 10, timeoutMs: 2000 }
const clip = (foeAlive: boolean, foeX = 1000): ReplayClip => ({
  version: 1,
  map: 'm',
  round: 1,
  event: { tick: 64, tMs: 1000, victim: 'p1', killer: 'p2' },
  frames: [0, 50, 100].map((tMs, tick) => ({
    tick,
    tMs,
    players: [
      { id: 'p1', alive: true, pos: [0, 0, 0], yawDeg: 0 },
      { id: 'p2', alive: foeAlive, pos: [foeX, 0, 0], yawDeg: 180 },
    ],
  })),
})
const opts = { fov: fovFromHorizontal(100), radiusDeg: 1, seed: 1 }

describe('审查回归', () => {
  test('反方向绕一大圈命中，偏差按最短角度记', () => {
    const s = new AngleSession(drill)
    s.start(0)
    s.tick(1001)
    s.press(1200, { right: -309, up: 0 })
    expect(s.trials[0]).toMatchObject({ outcome: 'hit' })
    expect((s.trials[0] as { errRight: number }).errRight).toBeCloseTo(1, 6)
  })

  test('击杀者当时已死亡，不生成练习', () => {
    expect(createDrill(clip(true), 50, opts)).toMatchObject({ ok: true })
    expect(createDrill(clip(false), 50, opts)).toMatchObject({ ok: false, reason: 'killer_dead' })
  })

  test('回放文件拒绝离谱的坐标，避免画网格时卡死', () => {
    expect(parseReplayFile(serializeReplayFile([clip(true, 16000)]))).not.toBeNull()
    expect(parseReplayFile(serializeReplayFile([clip(true, 1e19)]))).toBeNull()
  })

  test('WASM 越界访问不说成内存不够', () => {
    expect(explain(new WebAssembly.RuntimeError('memory access out of bounds')).message).toContain('读不懂')
    expect(explain(new RangeError('Array buffer allocation failed')).message).toContain('内存不够')
  })
})
