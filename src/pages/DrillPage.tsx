import { useMemo, useState } from 'react'
import { fovFromHorizontal, isInView } from '../domain/angle'
import { goTo } from '../ui/route'
import { newSeed } from '../domain/random'
import type { Drill } from '../domain/schema'
import { angleKey, compareAngle, type AngleSummary, type Trial } from '../domain/score'
import { AngleSession } from '../domain/session'
import { exportChallenge } from '../domain/challenge'
import { saveResult, UNSAVED } from '../storage/history'
import type { Settings } from '../storage/local'
import { TrainerStage, type RunInfo } from '../trainer/TrainerStage'
import { downloadText } from '../ui/download'
import { biasRight, biasUp, drillTitle, ms, percent, signed } from '../ui/format'
import { Conditions } from './Conditions'

/** back 只用于界面返回，不进入 Drill 与成绩存储。 */
export type Launch = { drill: Drill; back: { route: string; label: string } }
type Done = { summary: AngleSummary; trials: Trial[]; prev: AngleSummary | null; saved: boolean; info: RunInfo }

const OUTCOME = { hit: '命中', miss: '脱靶', timeout: '超时' }

function ShotPlot({ trials, radius }: { trials: Trial[]; radius: number }) {
  const shots = trials.flatMap((t, i) => (t.outcome === 'timeout' ? [] : [{ ...t, n: i + 1 }]))
  const far = Math.max(radius * 2.5, ...shots.map((s) => Math.max(Math.abs(s.errRight), Math.abs(s.errUp)) * 1.15))
  const k = 100 / far
  return (
    <figure className="plot">
      <svg viewBox="-112 -112 224 224" role="img" aria-label={`落点分布，共 ${shots.length} 枪`}>
        <rect x={-108} y={-108} width={216} height={216} className="plot-bg" />
        <path d="M-108 0H108M0 -108V108" className="plot-axis" />
        <circle r={radius * k} className="plot-target" />
        {shots.map((s) => {
          const x = s.errRight * k
          const y = -s.errUp * k
          return s.outcome === 'hit' ? (
            <circle key={s.n} cx={x} cy={y} r={4} className="plot-hit" />
          ) : (
            <path key={s.n} d={`M${x - 4} ${y - 4}l8 8m0 -8l-8 8`} className="plot-miss" />
          )
        })}
      </svg>
      <figcaption>圆圈是靶，圆点命中，叉号脱靶。画面边缘约 {far.toFixed(1)}°。</figcaption>
    </figure>
  )
}

export function DrillPage({ launch, settings }: { launch: Launch | null; settings: Settings }) {
  const [run, setRun] = useState(0)
  const [done, setDone] = useState<Done | null>(null)
  // 复练换种子，亮靶延迟不会被背下来；角度不变，成绩仍可比。
  const session = useMemo(
    () => (launch ? new AngleSession(run === 0 ? launch.drill : { ...launch.drill, seed: newSeed() }) : null),
    [launch, run],
  )

  if (!launch || !session)
    return (
      <div className="narrow">
        <h1>还没有选好角度</h1>
        <p>练习要从回放里的一次死亡生成，也可以打开别人给的挑战文件。刷新页面后需要重新选一次。</p>
        <a className="button primary" href="#/replay">
          去复盘
        </a>
      </div>
    )

  const { drill } = launch
  const title = drillTitle(drill)

  if (done) {
    const { summary: s, trials, prev, saved, info } = done
    const diff = prev && compareAngle(prev, s)
    return (
      <div className="result" data-testid="drill-result">
        <h1>{title}</h1>
        {diff && <p className="lead">{diff.verdict}</p>}
        {!saved && <p className="error" role="alert">{UNSAVED}</p>}
        <div className="result-body">
          <div>
            <dl className="stats">
              <div>
                <dt>首发命中率</dt>
                <dd>{percent(s.hitRate)}</dd>
                {diff && <p>{signed(diff.rateDelta * 100, ' 个百分点')}，对比上一组</p>}
              </div>
              <div>
                <dt>命中耗时中位数</dt>
                <dd>{ms(s.medianHitMs)}</dd>
                <p>
                  {s.hits} 个命中样本{diff && diff.timeDelta !== null && `，${signed(diff.timeDelta, ' ms')}`}
                </p>
              </div>
            </dl>
            <dl className="facts">
              <div><dt>脱靶</dt><dd>{s.misses}</dd></div>
              <div><dt>超时</dt><dd>{s.timeouts}</dd></div>
              <div><dt>左右平均</dt><dd>{biasRight(s.biasRight)}</dd></div>
              <div><dt>上下平均</dt><dd>{biasUp(s.biasUp)}</dd></div>
            </dl>
            <ol className="trials" aria-label="每次结果">
              {trials.map((t, i) => (
                <li key={i} data-outcome={t.outcome}>
                  <span>{OUTCOME[t.outcome]}</span>
                  <small>{t.outcome === 'timeout' ? '2 秒' : ms(t.timeMs)}</small>
                </li>
              ))}
            </ol>
          </div>
          <ShotPlot trials={trials} radius={drill.radiusDeg} />
        </div>
        <div className="row">
          <button
            className="primary"
            onClick={() => {
              setDone(null)
              setRun(run + 1)
            }}
          >
            再练十次
          </button>
          <a className="button" href={`#/${launch.back.route}`}>
            {launch.back.label}
          </a>
          <button onClick={() => downloadText('roundlab-challenge.json', exportChallenge(drill))}>导出挑战文件</button>
        </div>
        <p className="hint">耗时从靶出现算到点击，包含显示与鼠标延迟，不等于比赛里的反应时间。</p>
        <Conditions settings={settings} info={info} />
      </div>
    )
  }

  // 历史里的角度可能是在更大的 FOV 下练的，照样开练就会十次都看不见靶。
  if (!isInView({ right: drill.rightDeg, up: drill.upDeg }, drill.radiusDeg, fovFromHorizontal(settings.hFovDeg)))
    return (
      <div className="narrow">
        <h1>目标在画面之外</h1>
        <p>
          这个练习是{title}，按你现在 {settings.hFovDeg}° 的水平 FOV 看不见靶。调大 FOV 后可以再练。
        </p>
        <div className="row">
          <a className="button primary" href="#/settings">去调整 FOV</a>
          <a className="button" href={`#/${launch.back.route}`}>{launch.back.label}</a>
        </div>
      </div>
    )

  return (
    <TrainerStage
      session={session}
      settings={settings}
      intro={
        <>
          <h1>{title}</h1>
          <p>共十次，每次都从正前方开始。靶亮起前视角锁定，亮起后 2 秒内开第一枪，只算这一枪。</p>
        </>
      }
      hud={(s) => ({
        left: `第 ${Math.min(10, s.trials.length + (s.phase === 'feedback' ? 0 : 1))} / 10 次`,
        center: message(s),
        right: `命中 ${s.trials.filter((t) => t.outcome === 'hit').length}`,
      })}
      onDone={(s, info) => {
        const summary = s.summary()
        const conditions = { degPerCount: settings.degPerCount, hFovDeg: settings.hFovDeg, input: info.input }
        const key = angleKey(drill, conditions)
        void saveResult({ key, at: Date.now(), conditions, summary, drill }).then(({ prev, saved }) =>
          setDone({ summary, trials: [...s.trials], prev: prev as AngleSummary | null, saved, info }),
        )
      }}
      onQuit={() => goTo(launch.back.route)}
    />
  )
}

const message = (s: AngleSession): string => {
  if (s.phase === 'waiting') return s.early ? '点早了，这次不算。松开等靶亮起' : '等靶亮起'
  if (s.phase !== 'feedback') return ''
  const t = s.trials[s.trials.length - 1]!
  if (t.outcome === 'timeout') return '超时'
  return t.outcome === 'hit' ? `命中 ${ms(t.timeMs)}` : `脱靶，${biasRight(t.errRight)}，${biasUp(t.errUp)}`
}
