import type { Drill } from '../domain/schema'

export const deg = (v: number, digits = 1): string => `${Math.abs(v).toFixed(digits)}°`

const side = (v: number, pos: string, neg: string, zero: string, digits = 1) =>
  Number(Math.abs(v).toFixed(digits)) === 0 ? zero : `${v > 0 ? pos : neg} ${deg(v, digits)}`

export const turnRight = (v: number) => side(v, '向右', '向左', '左右不动')
export const turnUp = (v: number) => side(v, '向上', '向下', '上下不动')
/** 缺少眼高的练习俯仰固定为零。 */
export const isHorizontalOnly = (d: Drill) => d.upDeg === 0
export const drillTitle = (d: Drill) =>
  isHorizontalOnly(d) ? `${turnRight(d.rightDeg)}（仅水平）` : `${turnRight(d.rightDeg)}，${turnUp(d.upDeg)}`

export const biasRight = (v: number | null) => (v === null ? '—' : side(v, '偏右', '偏左', '居中'))
export const biasUp = (v: number | null) => (v === null ? '—' : side(v, '偏上', '偏下', '居中'))

export const percent = (v: number | null): string => (v === null ? '—' : `${Math.round(v * 100)}%`)
export const ms = (v: number | null): string => (v === null ? '—' : `${Math.round(v)} ms`)
export const signed = (v: number, unit: string): string => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(Math.round(v))}${unit}`

/** 相对死亡时刻的时间。 */
export const relTime = (relMs: number): string => {
  const s = (Math.abs(relMs) / 1000).toFixed(2)
  return s === '0.00' ? '死亡时刻' : relMs < 0 ? `死亡前 ${s} 秒` : `死亡后 ${s} 秒`
}
export const roundTime = (tMs: number): string => {
  const s = Math.max(0, tMs) / 1000
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`
}
