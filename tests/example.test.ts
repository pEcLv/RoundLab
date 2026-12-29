import { describe, expect, it } from 'vitest'
import { fovFromHorizontal } from '../src/domain/angle'
import { createDrill } from '../src/domain/sample'
import { replayClipSchema } from '../src/domain/schema'
import { createExampleMatch } from '../src/example/exampleMatch'

const match = createExampleMatch()
const opts = { fov: fovFromHorizontal(106.26), radiusDeg: 1.2, seed: 1 }
const drillAt = (id: string, rel: number) => {
  const { clip } = match.events.find((e) => e.id === id)!
  return createDrill(clip, clip.event.tMs + rel, opts)
}

describe('示例局', () => {
  it('全部片段符合 schema，玩家多于两名', () => {
    for (const e of match.events) expect(replayClipSchema.safeParse(e.clip).error).toBeUndefined()
    expect(match.players.length).toBeGreaterThan(2)
  })
  it('第一个事件前 1 秒约为右 12°、上 2°', () => {
    const r = drillAt('e1', -1000)
    if (!r.ok) throw new Error(r.reason)
    expect(r.drill.rightDeg).toBeCloseTo(12, 0)
    expect(r.drill.upDeg).toBeCloseTo(2, 0)
  })
  it('高处对手为向左', () => {
    const r = drillAt('e2', -1000)
    if (!r.ok) throw new Error(r.reason)
    expect(r.drill.rightDeg).toBeCloseTo(-27, 0)
  })
  it('数据缺口处不可用，挪开后可用', () => {
    expect(drillAt('e3', -1000)).toMatchObject({ ok: false, reason: 'data_gap' })
    expect(drillAt('e3', -500).ok).toBe(true)
  })
  it('坠落没有击杀者', () => {
    expect(drillAt('e4', -1000)).toMatchObject({ ok: false, reason: 'no_killer' })
  })
  it('画面外的目标提示改选，稍后可用；片段在回合开始处截断', () => {
    expect(drillAt('e5', -1000)).toMatchObject({ ok: false, reason: 'out_of_view' })
    expect(drillAt('e5', -300).ok).toBe(true)
    expect(match.events.find((e) => e.id === 'e5')!.clip.frames[0]!.tMs).toBeGreaterThanOrEqual(0)
  })
})
