import type { ImportStatus } from '../review/useMatch'

const STAGES = {
  checking: '检查文件',
  loading: '载入解析器',
  reading: '读取文件',
  header: '解析文件头',
  deaths: '查找死亡事件',
  time: '换算时间',
} as const

type Props = { status: ImportStatus; onOpen: (f: File) => void; onCancel: () => void }

export function ImportPage({ status, onOpen, onCancel }: Props) {
  const running = status.at === 'running'
  return (
    <div className="narrow">
      <h1>复盘本地录像</h1>
      <p>选一份未压缩的 CS2 录像（.dem），或本地转换工具生成的回放文件（.json）。文件只在这台电脑上读取，不会上传，关闭页面后也不保留。</p>
      <p className="notice">
        录像解析还在试验阶段，没有用真实录像核对过。请先在游戏里回放同一时刻，确认位置和左右方向一致，再相信练习角度。
      </p>
      <div className="row">
        <label className={running ? 'button file off' : 'button primary file'}>
          选择文件
          <input
            type="file"
            accept=".dem,.json"
            disabled={running}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) onOpen(f)
            }}
          />
        </label>
        {running && <button onClick={onCancel}>取消</button>}
        <a className="button" href="#/replay">
          先看示例局
        </a>
      </div>
      <div role="status">
        {running && <p>正在{STAGES[status.stage]}……</p>}
        {status.at === 'cancelled' && <p>已取消，可以重新选择。</p>}
      </div>
      {status.at === 'error' && (
        <div role="alert">
          <p className="error">{status.message}</p>
          <p>可以换一份录像，或在电脑上用本地转换工具处理。它用的解析器版本更新，用法见项目 README 的「本地转换工具」。</p>
          {status.detail && (
            <details>
              <summary>解析器的原始信息</summary>
              <pre>{status.detail}</pre>
            </details>
          )}
        </div>
      )}
      <h2>读到录像之后</h2>
      <p>先选自己的名字，再选一次死亡。每次死亡的轨迹在选中时才读取，大录像可能要等一会儿。</p>
      <p>录像里没有核实过的眼睛高度，所以真实录像生成的练习只包含水平方向。</p>
      {import.meta.env.DEV && (
        <p className="hint">
          开发环境：<a href="#/lab">解析实验</a>可以查看解析器字段与耗时。
        </p>
      )}
    </div>
  )
}
