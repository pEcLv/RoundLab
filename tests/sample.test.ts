import { describe, expect, it } from 'vitest'
import { fovFromHorizontal } from '../src/domain/angle'
import { createDrill, cutFrames, frameAt } from '../src/domain/sample'
import { drillSchema, replayClipSchema, type Frame, type Pose, type ReplayClip } from '../src/domain/schema'

const opts = { fov: fovFromHorizontal(106.26), radiusDeg: 1.2, seed: 1 }

const me: Pose = { id: 'a', alive: true, pos: [0, 0, 0], eye: [0, 0, 64], yawDeg: 0, pitchDeg: 0 }
const foe: Pose = { id: 'b', alive: true, pos: [100, -20, 0], eye: [100, -20, 64], yawDeg: 180, pitchDeg: 0 }
const frame = (tMs: number, players: Pose[] = [me, foe]): Frame => ({ tick: Math.max(0, tMs), tMs, players })
const clip = (frames: Frame[], event: Partial<ReplayClip['event']> = {}): ReplayClip => ({
  version: 1, map: 'm', round: 1, event: { tick: 5000, tMs: 5000, victim: 'a', killer: 'b', ...event }, frames,
})
const at4000 = (a: Partial<Pose> = {}, b: Partial<Pose> = {}) => clip([frame(4000, [{ ...me, ...a }, { ...foe, ...b }])])
const reason = (c: ReplayClip, t = 4000, o = opts) => {
  const r = createDrill(c, t, o)
  return r.ok ? 'ok' : r.reason
}

describe('取样', () => {
  it('选不晚于指定时刻的最近帧', () => {
    const f = [frame(0), frame(10), frame(20)]
    expect(frameAt(f, 19.9)?.tMs).toBe(10)
    expect(frameAt(f, 20)?.tMs).toBe(20)
    expect(frameAt(f, 99)?.tMs).toBe(20)
    expect(frameAt(f, -1)).toBeNull()
  })
  it('重复帧取最后一条', () => {
    const later = frame(10, [{ ...me, yawDeg: 9 }, foe])
    expect(frameAt([frame(0), frame(10), later, frame(20)], 15)).toBe(later)
  })
  it('片段按前 5 秒、后 2 秒截取，并受回合边界限制', () => {
    const f = Array.from({ length: 101 }, (_, i) => frame(i * 100))
    const mid = cutFrames(f, 6000, 0, 10_000)
    expect([mid[0]!.tMs, mid.at(-1)!.tMs]).toEqual([1000, 8000])
    const edge = cutFrames(f, 3000, 500, 4000)
    expect([edge[0]!.tMs, edge.at(-1)!.tMs]).toEqual([500, 4000])
  })
})

describe('生成练习', () => {
  it('有效片段生成符合 schema 的练习', () => {
    const r = createDrill(at4000(), 4000, opts)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.horizontalOnly).toBe(false)
    expect(r.drill.rightDeg).toBeCloseTo(11.31, 2)
    expect(drillSchema.safeParse(r.drill).success).toBe(true)
  })
  it.each([
    ['玩家眼高缺失', { eye: undefined }, {}],
    ['击杀者眼高缺失', {}, { eye: undefined }],
    ['俯仰缺失', { pitchDeg: undefined }, {}],
  ])('%s时仅练水平', (_, a, b) => {
    const r = createDrill(at4000({ pitchDeg: 5, ...a }, b), 4000, opts)
    expect(r).toMatchObject({ ok: true, horizontalOnly: true, drill: { upDeg: 0 } })
  })
  it('差距恰好 100 ms 可用，超过则禁用', () => {
    const c = clip([frame(4000), frame(4500)])
    expect(reason(c, 4100)).toBe('ok')
    expect(reason(c, 4101)).toBe('data_gap')
  })
  it.each([
    ['环境死亡', clip([frame(4000)], { killer: null }), 4000, 'no_killer'],
    ['自杀', clip([frame(4000)], { killer: 'a' }), 4000, 'suicide'],
    ['早于片段（跨回合）', clip([frame(4000)]), 3999, 'outside_round'],
    ['晚于片段', clip([frame(4000)]), 4200, 'outside_round'],
    ['死亡之后', clip([frame(4000), frame(5000)]), 5000, 'player_dead'],
    ['玩家标记为死亡', at4000({ alive: false }), 4000, 'player_dead'],
    ['玩家缺失', clip([frame(4000, [foe])]), 4000, 'player_missing'],
    ['击杀者缺失', clip([frame(4000, [me])]), 4000, 'killer_missing'],
    ['没有水平朝向', at4000({ yawDeg: undefined }), 4000, 'no_yaw'],
    ['水平重合', at4000({}, { eye: [0, 0, 200] }), 4000, 'overlap'],
    ['坐标 NaN', at4000({ eye: [Number.NaN, 0, 0] }), 4000, 'bad_number'],
    ['朝向 Infinity', at4000({ yawDeg: Infinity }), 4000, 'bad_number'],
    ['取样时间 NaN', at4000(), Number.NaN, 'bad_number'],
  ])('%s：禁用并给出原因', (_, c, t, expected) => {
    expect(reason(c, t)).toBe(expected)
  })
  it('超出视场时报告真实角度，不截断', () => {
    const r = createDrill(at4000({ yawDeg: 90 }), 4000, opts)
    expect(r).toMatchObject({ ok: false, reason: 'out_of_view' })
    if (!r.ok) expect(r.rightDeg).toBeCloseTo(101.31, 2)
  })
  it('缩小 FOV 会让边缘目标不可用', () => {
    const c = at4000({ yawDeg: 30 })
    expect(reason(c)).toBe('ok')
    expect(reason(c, 4000, { ...opts, fov: fovFromHorizontal(80) })).toBe('out_of_view')
  })
})

describe('schema 拒绝无效输入', () => {
  const good = at4000()
  it('接受有效片段与重复时间', () => {
    expect(replayClipSchema.safeParse(good).success).toBe(true)
    expect(replayClipSchema.safeParse(clip([frame(1), frame(1)])).success).toBe(true)
  })
  it.each([
    ['时间倒退', clip([frame(2), frame(1)])],
    ['非有限坐标', at4000({ pos: [0, Infinity, 0] })],
    ['版本不符', { ...good, version: 2 }],
    ['空片段', clip([])],
    ['未知字段', { ...good, path: 'C:/demo' }],
  ])('%s', (_, value) => {
    expect(replayClipSchema.safeParse(value).success).toBe(false)
  })
  it.each([
    ['半径为零', { radiusDeg: 0 }],
    ['次数被改', { trials: 11 }],
    ['超时被改', { timeoutMs: 9999 }],
    ['角度 NaN', { rightDeg: Number.NaN }],
  ])('练习：%s', (_, patch) => {
    const r = createDrill(good, 4000, opts)
    if (!r.ok) throw new Error('应当可用')
    expect(drillSchema.safeParse({ ...r.drill, ...patch }).success).toBe(false)
  })
})
