import { describe, expect, it } from 'vitest'
import { fovFromHorizontal } from '../src/domain/angle'
import { exportChallenge, importChallenge } from '../src/domain/challenge'
import type { Drill } from '../src/domain/schema'
import { summarizeAngle, summarizeWarmup } from '../src/domain/score'
import { clearResults, groupResults, listResults, saveResult, type StoredResult } from '../src/storage/history'

const fov = fovFromHorizontal(106.26)
const drill: Drill = { version: 1, mode: 'angle', rightDeg: 12.345678, upDeg: -2.5, radiusDeg: 1.2, seed: 5, trials: 10, timeoutMs: 2000 }
const message = (text: string) => {
  const r = importChallenge(text, fov)
  return r.ok ? '通过' : r.message
}
const patched = (patch: object) => JSON.stringify({ ...drill, ...patch })

describe('挑战文件', () => {
  it('只导出白名单字段，往返一致', () => {
    const dirty = { ...drill, name: '甲', map: 'x', path: 'C:/a.dem' } as Drill
    const text = exportChallenge(dirty)
    expect(Object.keys(JSON.parse(text))).toEqual(['version', 'mode', 'rightDeg', 'upDeg', 'radiusDeg', 'seed', 'trials', 'timeoutMs'])
    expect(importChallenge(text, fov)).toEqual({ ok: true, drill: { ...drill, rightDeg: 12.35 } })
  })
  it.each([
    ['未知字段', patched({ url: 'https://example.com' }), '不该有的字段'],
    ['原型字段', `{"__proto__":{"x":1},${JSON.stringify(drill).slice(1)}`, '不该有的字段'],
    ['版本', patched({ version: 2 }), '版本'],
    ['靶半径为零', patched({ radiusDeg: 0 }), 'radiusDeg'],
    ['靶半径为负', patched({ radiusDeg: -1 }), 'radiusDeg'],
    ['次数', patched({ trials: 1000000 }), 'trials'],
    ['超时', patched({ timeoutMs: 1 }), 'timeoutMs'],
    ['数值溢出', JSON.stringify(drill).replace('12.345678', '1e999'), 'rightDeg'],
    ['角度写成脚本', patched({ rightDeg: '<script>alert(1)</script>' }), 'rightDeg'],
    ['画面之外', patched({ rightDeg: 170 }), '画面之外'],
    ['不是对象', '[]', '不是挑战文件'],
    ['不是 JSON', 'alert(1)', '不是有效的 JSON'],
    ['超过 16 KB', JSON.stringify(drill) + ' '.repeat(16 * 1024), '超过 16 KB'],
  ])('拒绝：%s', (_, text, expected) => {
    expect(message(text)).toContain(expected)
  })
})

describe('成绩历史', () => {
  const conditions = { degPerCount: 0.04, hFovDeg: 106.26, input: 'raw' as const }
  const result = (key: string, at: number, d: Drill | null = drill): StoredResult => ({
    key, at, conditions, drill: d, summary: d ? summarizeAngle([{ outcome: 'timeout' }]) : summarizeWarmup(at, 1),
  })
  it('没有 IndexedDB 时退化为内存，仍能对比上一次', async () => {
    expect(await saveResult(result('w', 1, null))).toEqual({ prev: null, saved: false })
    expect(await saveResult(result('a', 2))).toEqual({ prev: null, saved: false })
    expect(await saveResult(result('w', 3, null))).toMatchObject({ prev: { shots: 1 }, saved: false })
    const { results, readable } = await listResults()
    expect([results.map((r) => r.at), readable]).toEqual([[1, 2, 3], false])
    await expect(clearResults()).rejects.toThrow()
    expect((await listResults()).results).toEqual([])
  })
  it('按条件分组，最近练过的在前', () => {
    const groups = groupResults([result('a', 1), result('b', 2), result('a', 3)])
    expect(groups.map((g) => [g.key, g.results.map((r) => r.at)])).toEqual([['a', [3, 1]], ['b', [2]]])
    expect(groupResults([result('w1', 1, null), result('w2', 2, null)]).map((g) => g.results.length)).toEqual([2])
  })
})
