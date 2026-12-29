import { MAX_REPLAY_FILE_BYTES } from '../domain/replayFile'
import type { ReplayClip } from '../domain/schema'
import type { ReplayMatch } from '../review/match'
import { DemoProblem, type OpenStage } from './demo'
import { checkHeader } from './header'
import type { ImportReply, ImportRequest } from './import.worker'

/**
 * 解析库会把整份录像复制进 WASM 内存，占用约为文件的两倍。
 * 600 MB 的填充文件在 15 GB 内存的机器上读得下，更大的没有试过。
 */
export const MAX_DEMO_BYTES = 600 * 2 ** 20

const mb = (n: number) => `${Math.round(n / 2 ** 20)} MB`

/** 读入内存之前能判断的问题都在这里拦下。 */
export const checkFile = async (file: File): Promise<'demo' | 'file'> => {
  if (file.size === 0) throw new DemoProblem('文件是空的。')
  if (/\.json$/i.test(file.name)) {
    if (file.size > MAX_REPLAY_FILE_BYTES)
      throw new DemoProblem(`回放文件有 ${mb(file.size)}，上限是 ${mb(MAX_REPLAY_FILE_BYTES)}。`)
    return 'file'
  }
  const head = checkHeader(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
  if (!head.ok) throw new DemoProblem(head.message)
  if (file.size > MAX_DEMO_BYTES)
    throw new DemoProblem(`录像有 ${mb(file.size)}，浏览器里最多读 ${mb(MAX_DEMO_BYTES)}。可以改用本地转换工具。`)
  return 'demo'
}

/** 一份录像对应一个 Worker。释放即终止，旧任务的消息不会再到达。 */
export class ImportClient {
  private readonly worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' })
  private readonly waiting = new Map<string, { resolve: (c: ReplayClip) => void; reject: (e: DemoProblem) => void }>()
  private opening: { resolve: (m: ReplayMatch) => void; reject: (e: DemoProblem) => void } | null = null
  private broken = false

  constructor(private readonly onStage: (s: OpenStage) => void) {
    this.worker.onmessage = ({ data }: MessageEvent<ImportReply>) => {
      if (data.type === 'stage') this.onStage(data.stage)
      else if (data.type === 'opened') this.opening?.resolve(data.match)
      else if (data.type === 'clip') this.take(data.id)?.resolve(data.clip)
      else {
        const problem = new DemoProblem(data.message, data.detail)
        if (data.id === null) this.opening?.reject(problem)
        else this.take(data.id)?.reject(problem)
      }
    }
    this.worker.onerror = (e) => {
      this.broken = true
      const problem = new DemoProblem('解析进程意外退出，请重新选择录像。', e.message)
      this.opening?.reject(problem)
      for (const id of [...this.waiting.keys()]) this.take(id)!.reject(problem)
    }
  }

  open(file: File, kind: 'demo' | 'file'): Promise<ReplayMatch> {
    return new Promise((resolve, reject) => {
      this.opening = { resolve, reject }
      this.send({ type: 'open', file, kind })
    })
  }

  clip(id: string): Promise<ReplayClip> {
    if (this.broken) return Promise.reject(new DemoProblem('解析进程已退出，请重新选择录像。'))
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      this.send({ type: 'clip', id })
    })
  }

  dispose(): void {
    this.worker.terminate()
    this.waiting.clear()
    this.opening = null
  }

  private send(m: ImportRequest) {
    this.worker.postMessage(m)
  }

  private take(id: string) {
    const w = this.waiting.get(id)
    this.waiting.delete(id)
    return w
  }
}
