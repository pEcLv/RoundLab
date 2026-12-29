import { useMemo, useState } from 'react'
import { goTo } from '../ui/route'
import { newSeed } from '../domain/random'
import { warmupKey, type WarmupSummary } from '../domain/score'
import { WarmupSession } from '../domain/session'
import { saveResult, UNSAVED } from '../storage/history'
import type { Settings } from '../storage/local'
import { TrainerStage, type RunInfo } from '../trainer/TrainerStage'
import { percent, signed } from '../ui/format'
import { Conditions } from './Conditions'

type Done = { summary: WarmupSummary; prev: WarmupSummary | null; saved: boolean; info: RunInfo }

export function WarmupPage({ settings }: { settings: Settings }) {
  const [run, setRun] = useState(() => ({ seed: newSeed(), n: 0 }))
  const [done, setDone] = useState<Done | null>(null)
  const session = useMemo(() => new WarmupSession(run.seed), [run])
  const again = (seed: number) => {
    setDone(null)
    setRun({ seed, n: run.n + 1 })
  }

  if (done) {
    const { summary: s, prev, saved, info } = done
    const delta = prev && prev.accuracy !== null && s.accuracy !== null ? (s.accuracy - prev.accuracy) * 100 : null
    return (
      <div className="result" data-testid="warmup-result">
        <h1>热身结束</h1>
        {!saved && <p className="error" role="alert">{UNSAVED}</p>}
        <dl className="stats">
          <div>
            <dt>命中</dt>
            <dd>{s.hits}</dd>
            {prev && <p>{signed(s.hits - prev.hits, '')}，对比上次同一组</p>}
          </div>
          <div>
            <dt>准确率</dt>
            <dd>{percent(s.accuracy)}</dd>
            {delta !== null && <p>{signed(delta, ' 个百分点')}</p>}
          </div>
          <div>
            <dt>开枪</dt>
            <dd>{s.shots}</dd>
          </div>
        </dl>
        <div className="row">
          <button className="primary" onClick={() => again(run.seed)}>
            同一组靶位再练
          </button>
          <button onClick={() => again(newSeed())}>换一组靶位</button>
          <a className="button" href="#/replay">
            去复盘
          </a>
        </div>
        <Conditions settings={settings} info={info} />
      </div>
    )
  }

  return (
    <TrainerStage
      session={session}
      settings={settings}
      intro={
        <>
          <h1>60 秒热身</h1>
          <p>打掉橙色的靶，命中后立刻换下一个。不限开枪次数，脱靶会拉低准确率。</p>
          {!settings.calibrated && (
            <p>
              正在用默认灵敏度，转一圈约 9000 个鼠标计数。<a href="#/settings">先校准</a>
            </p>
          )}
        </>
      }
      hud={(s, now) => ({
        left: `剩余 ${Math.ceil(s.remainingMs(now) / 1000)} 秒`,
        center: '',
        right: `命中 ${s.hits}　准确率 ${percent(s.summary().accuracy)}`,
      })}
      onDone={(s, info) => {
        const summary = s.summary()
        const conditions = { degPerCount: settings.degPerCount, hFovDeg: settings.hFovDeg, input: info.input }
        const key = warmupKey(s.seed, conditions)
        void saveResult({ key, at: Date.now(), conditions, summary, drill: null }).then(({ prev, saved }) =>
          setDone({ summary, prev: prev as WarmupSummary | null, saved, info }),
        )
      }}
      onQuit={() => goTo('')}
    />
  )
}
