/** 解析实验 Worker 的消息。只报告阶段，不编造百分比。 */
export type Stage = 'loading' | 'reading' | 'header' | 'deaths' | 'ticks'
export type ProbeReport = {
  fileMB: number
  wasmMB: number
  timingsMs: Partial<Record<Stage, number>>
  header: Record<string, unknown>
  deathCount: number
  /** 字段名到「有值样本数 / 样本数」，不含玩家名与 64 位 ID。 */
  fields: Record<string, string>
  steamidType: string
  samples: Record<string, unknown>[]
}
export type ProbeMessage =
  | { type: 'stage'; stage: Stage }
  | { type: 'done'; report: ProbeReport }
  | { type: 'error'; stage: Stage; message: string }
