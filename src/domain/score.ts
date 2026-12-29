import type { Drill } from './schema'

/** 计分或判定规则改变时递增，旧成绩不再与新成绩对比。 */
export const RULES_VERSION = 1

/** err* 为落点减靶心：右、上为正。 */
export type Trial =
  | { outcome: 'hit' | 'miss'; timeMs: number; errRight: number; errUp: number }
  | { outcome: 'timeout' }

export type AngleSummary = {
  mode: 'angle'
  trials: number
  hits: number
  misses: number
  timeouts: number
  hitRate: number
  /** 只统计命中样本，样本数即 hits。没有命中为 null。 */
  medianHitMs: number | null
  /** 所有已开枪样本的平均偏差。没有开枪为 null。 */
  biasRight: number | null
  biasUp: number | null
}

export type WarmupSummary = { mode: 'warmup'; shots: number; hits: number; accuracy: number | null }
export type Summary = AngleSummary | WarmupSummary

export const median = (values: number[]): number | null => {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

const mean = (v: number[]): number | null => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)

export const summarizeAngle = (trials: Trial[]): AngleSummary => {
  const shots = trials.filter((t) => t.outcome !== 'timeout')
  const hits = shots.filter((t) => t.outcome === 'hit')
  return {
    mode: 'angle',
    trials: trials.length,
    hits: hits.length,
    misses: shots.length - hits.length,
    timeouts: trials.length - shots.length,
    hitRate: trials.length ? hits.length / trials.length : 0,
    medianHitMs: median(hits.map((t) => t.timeMs)),
    biasRight: mean(shots.map((t) => t.errRight)),
    biasUp: mean(shots.map((t) => t.errUp)),
  }
}

export const summarizeWarmup = (shots: number, hits: number): WarmupSummary => ({
  mode: 'warmup',
  shots,
  hits,
  accuracy: shots ? hits / shots : null,
})

export type InputMode = 'raw' | 'adjusted'
export type Conditions = { degPerCount: number; hFovDeg: number; input: InputMode }

const conditionKey = (c: Conditions) => `r${RULES_VERSION}|g${c.degPerCount.toFixed(6)}|f${c.hFovDeg.toFixed(2)}|${c.input}`

/** 种子只影响亮靶延迟，不改变题目，所以不参与角度练习的匹配。 */
export const angleKey = (d: Drill, c: Conditions): string =>
  `angle|${d.rightDeg.toFixed(2)}|${d.upDeg.toFixed(2)}|${d.radiusDeg}|${d.trials}|${d.timeoutMs}|${conditionKey(c)}`

/** 热身靶位由种子决定，必须种子相同才可比。 */
export const warmupKey = (seed: number, c: Conditions): string => `warmup|${seed}|${conditionKey(c)}`

export type Comparison = { rateDelta: number; timeDelta: number | null; verdict: string }

export const compareAngle = (prev: AngleSummary, now: AngleSummary): Comparison => {
  const rateDelta = now.hitRate - prev.hitRate
  const timeDelta = prev.medianHitMs === null || now.medianHitMs === null ? null : now.medianHitMs - prev.medianHitMs
  const faster = timeDelta !== null && timeDelta < 0
  const slower = timeDelta !== null && timeDelta > 0
  let verdict: string
  if (rateDelta > 0) verdict = slower ? '命中更多，但用时更长。' : faster ? '命中更多，也更快。' : '命中更多。'
  else if (rateDelta < 0) verdict = faster ? '更快了，但命中减少，不算全面进步。' : '命中减少，先把准度找回来。'
  else verdict = faster ? '命中持平，用时更短。' : slower ? '命中持平，用时更长。' : '与上次持平。'
  return { rateDelta, timeDelta, verdict }
}
