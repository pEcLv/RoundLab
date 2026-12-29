import { useEffect, useRef, useState } from 'react'
import type { ProbeMessage, ProbeReport, Stage } from '../parser/protocol'

const STAGES: Record<Stage, string> = {
  loading: '载入解析器',
  reading: '读取文件',
  header: '解析文件头',
  deaths: '提取死亡事件',
  ticks: '提取死亡前后位置',
}
type State =
  | { at: 'idle' }
  | { at: 'running'; stage: Stage }
  | { at: 'cancelled' }
  | { at: 'done'; report: ProbeReport }
  | { at: 'error'; stage: Stage; message: string }

/** 仅开发环境。用本机录像检查解析器字段、耗时与内存，不接入产品流程。 */
export default function ParserLabPage() {
  const worker = useRef<Worker | null>(null)
  const [state, setState] = useState<State>({ at: 'idle' })
  const stop = () => {
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => stop, [])

  const start = (file: File) => {
    stop()
    const w = new Worker(new URL('../parser/probe.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    setState({ at: 'running', stage: 'loading' })
    w.onmessage = ({ data }: MessageEvent<ProbeMessage>) => {
      // 旧任务的迟到消息直接丢弃。
      if (worker.current !== w) return
      if (data.type === 'stage') setState({ at: 'running', stage: data.stage })
      else {
        stop()
        setState(data.type === 'done' ? { at: 'done', report: data.report } : { at: 'error', stage: data.stage, message: data.message })
      }
    }
    w.onerror = (e) => {
      if (worker.current !== w) return
      stop()
      setState({ at: 'error', stage: 'loading', message: e.message || '解析进程意外退出' })
    }
    w.postMessage(file)
  }

  return (
    <div className="narrow">
      <h1>解析实验</h1>
      <p>选一份未压缩的 CS2 .dem 文件，检查解析器能读出哪些字段。文件只在本机读取。结果不含玩家名和账号 ID，可以抄进 docs/spike.md。</p>
      <div className="row">
        <input
          type="file"
          aria-label="选择录像"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) start(f)
          }}
        />
        {state.at === 'running' && (
          <button
            onClick={() => {
              stop()
              setState({ at: 'cancelled' })
            }}
          >
            取消
          </button>
        )}
      </div>
      <p role="status">
        {state.at === 'running' && `正在${STAGES[state.stage]}`}
        {state.at === 'cancelled' && '已取消，可以重新选择。'}
        {state.at === 'error' && `停在「${STAGES[state.stage]}」：${state.message}`}
        {state.at === 'done' && `完成，找到 ${state.report.deathCount} 次死亡。`}
      </p>
      {state.at === 'done' && <pre>{JSON.stringify(state.report, null, 2)}</pre>}
    </div>
  )
}
