import { useEffect, useMemo, useRef, useState } from 'react'
import { fovFromHorizontal } from '../domain/angle'
import { newSeed } from '../domain/random'
import { serializeReplayFile, thinClip } from '../domain/replayFile'
import { createDrill, DEFAULT_LEAD_MS, frameAt, MAX_SAMPLE_GAP_MS, REASONS } from '../domain/sample'
import type { ReplayClip } from '../domain/schema'
import { clipBounds, drawReplay } from '../review/drawReplay'
import type { ReplayMatch } from '../review/match'
import type { ReplayState } from '../review/state'
import type { ClipStatus } from '../review/useMatch'
import type { Settings } from '../storage/local'
import { downloadText } from '../ui/download'
import { relTime, roundTime, turnRight, turnUp } from '../ui/format'
import type { Launch } from './DrillPage'

const SPEEDS = [0.5, 1, 2]
const RADII: [number, string][] = [[0.8, '小'], [1.2, '中'], [2, '大']]
/** 播放时 React 面板的刷新间隔。画布与时间轴仍逐帧更新。 */
const PANEL_MS = 100

type ViewerProps = {
  clip: ReplayClip
  names: Map<string, string>
  state: ReplayState
  settings: Settings
  onState: (s: ReplayState) => void
  onSettings: (s: Settings) => void
  onLaunch: (l: Launch) => void
}

function Viewer({ clip, names, state: saved, settings, onState, onSettings, onLaunch }: ViewerProps) {
  const name = (id: string) => names.get(id) ?? id
  const deathMs = clip.event.tMs
  const minRel = clip.frames[0]!.tMs - deathMs
  const maxRel = clip.frames[clip.frames.length - 1]!.tMs - deathMs

  // 片段可能短于 1 秒，默认位置要落在片段内。
  const state = { ...saved, relMs: Math.max(minRel, Math.min(maxRel, saved.relMs)) }

  const canvas = useRef<HTMLCanvasElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const clock = useRef(state.relMs)
  const latest = useRef(state)
  latest.current = state
  const [playing, setPlaying] = useState(false)

  const bounds = useMemo(() => clipBounds(clip), [clip])
  const gaps = useMemo(
    () =>
      clip.frames.flatMap((f, i) => {
        const next = clip.frames[i + 1]
        return next && next.tMs - f.tMs > MAX_SAMPLE_GAP_MS ? [[f.tMs - deathMs, next.tMs - deathMs] as const] : []
      }),
    [clip, deathMs],
  )

  // 画布：时间存在 ref 中，逐帧绘制不触发 React 更新。
  useEffect(() => {
    const el = canvas.current!
    const g = el.getContext('2d')!
    let raf = 0
    let last = 0
    let panelAt = 0
    let drawn = ''
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (playing) {
        if (last) clock.current = Math.min(maxRel, clock.current + (now - last) * latest.current.speed)
        const ended = clock.current >= maxRel
        if (now - panelAt >= PANEL_MS || ended) {
          panelAt = now
          latest.current = { ...latest.current, relMs: clock.current }
          onState(latest.current)
        }
        if (ended) setPlaying(false)
      }
      last = now
      const dpr = Math.min(devicePixelRatio, 2)
      const { clientWidth: w, clientHeight: h } = el
      const frame = frameAt(clip.frames, clock.current + deathMs)
      const stale = frame !== null && clock.current + deathMs - frame.tMs > MAX_SAMPLE_GAP_MS
      const key = `${frame?.tMs}|${stale}|${w}|${h}|${dpr}`
      if (key === drawn) return
      drawn = key
      el.width = Math.round(w * dpr)
      el.height = Math.round(h * dpr)
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawReplay(g, w, h, clip, frame, bounds, names, stale)
      if (slider.current) slider.current.value = String(clock.current)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing, clip, deathMs, maxRel, bounds, names, onState])

  const update = (patch: Partial<ReplayState>) => {
    // 同一次操作里可能连续更新，先写回 ref，后一次才不会覆盖前一次。
    const next = { ...latest.current, relMs: clock.current, ...patch }
    latest.current = next
    clock.current = next.relMs
    if (slider.current) slider.current.value = String(next.relMs)
    onState(next)
  }
  const seek = (rel: number) => {
    setPlaying(false)
    update({ relMs: Math.max(minRel, Math.min(maxRel, rel)) })
  }
  const togglePlay = () => {
    if (!playing && clock.current >= maxRel) update({ relMs: minRel })
    setPlaying(!playing)
  }

  const result = createDrill(clip, state.relMs + deathMs, {
    fov: fovFromHorizontal(settings.hFovDeg),
    radiusDeg: settings.radiusDeg,
    seed: 0,
  })
  const pct = (rel: number) => `${((rel - minRel) / (maxRel - minRel)) * 100}%`

  return (
    <>
      <section className="field" aria-label="回放">
        <canvas ref={canvas} role="img" aria-label={`俯视回放，第 ${clip.round} 回合，${relTime(state.relMs)}`} />
        <p className="field-note">没有墙体信息，连线不代表当时看得见。</p>
        <div className="timeline">
          <div className="marks" aria-hidden="true">
            {gaps.map(([a, b]) => (
              <i key={a} className="gap" style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} />
            ))}
            <i className="death" style={{ left: pct(0) }} />
          </div>
          <input
            ref={slider}
            type="range"
            min={minRel}
            max={maxRel}
            step="any"
            defaultValue={state.relMs}
            aria-label="回放时间"
            aria-valuetext={relTime(state.relMs)}
            onChange={(e) => seek(Number(e.target.value))}
            onKeyDown={(e) => {
              const d = { ArrowLeft: -50, ArrowRight: 50 }[e.key]
              if (!d) return
              e.preventDefault()
              seek(clock.current + d)
            }}
          />
        </div>
        <div className="controls">
          <button onClick={togglePlay}>{playing ? '暂停' : '播放'}</button>
          <button onClick={() => seek(clock.current - 50)} aria-label="后退 50 毫秒">
            −50 ms
          </button>
          <button onClick={() => seek(clock.current + 50)} aria-label="前进 50 毫秒">
            +50 ms
          </button>
          <button onClick={() => seek(-DEFAULT_LEAD_MS)}>死亡前 1 秒</button>
          <button onClick={() => seek(0)}>死亡时刻</button>
          <div className="segmented" role="group" aria-label="播放速度">
            {SPEEDS.map((s) => (
              <button key={s} aria-pressed={state.speed === s} onClick={() => update({ speed: s })}>
                {s}×
              </button>
            ))}
          </div>
          <output data-testid="time">
            {relTime(state.relMs)}
            <small>回合 {roundTime(state.relMs + deathMs)}</small>
          </output>
        </div>
      </section>

      <section className={result.ok ? 'drill-card' : 'drill-card off'} data-testid="drill-card">
        <h2>此刻的转枪</h2>
        {result.ok ? (
          <>
            <p className="angle">
              <span>{turnRight(result.drill.rightDeg)}</span>
              <span>{result.horizontalOnly ? '仅水平' : turnUp(result.drill.upDeg)}</span>
            </p>
            <p>
              {name(clip.event.victim)}的准星转到{name(clip.event.killer!)}{result.horizontalOnly ? '所在方向' : '眼部位置'}所需的角度，两人相距 {Math.round(result.distance)} 单位。
            </p>
            {result.horizontalOnly && <p>眼高数据不全，这个练习只包含水平方向。</p>}
          </>
        ) : (
          <p className="reason" role="status">
            {REASONS[result.reason]}
            {result.rightDeg !== undefined && `当时需要${turnRight(result.rightDeg)}。`}
          </p>
        )}
        <div className="radius">
          <span id="radius-label">靶子大小</span>
          <div className="segmented" role="group" aria-labelledby="radius-label">
            {RADII.map(([r, label]) => (
              <button key={r} aria-pressed={settings.radiusDeg === r} onClick={() => onSettings({ ...settings, radiusDeg: r })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <button
          className="primary needs-mouse"
          disabled={!result.ok}
          onClick={() => {
            if (!result.ok) return
            // 播放中文字比画布晚最多 100 毫秒，以生成练习的那一刻为准返回
            update({ relMs: state.relMs })
            onLaunch({
              drill: { ...result.drill, seed: newSeed() },
              back: { route: 'replay', label: `回到第 ${clip.round} 回合，${relTime(state.relMs)}` },
            })
          }}
        >
          练这个角度
        </button>
        <p className="coarse-only">手机上只能查看，练习需要电脑和鼠标。</p>
      </section>
    </>
  )
}

type Props = Omit<ViewerProps, 'clip' | 'names'> & {
  match: ReplayMatch
  clips: Record<string, ClipStatus>
  onLoadClip: (eventId: string) => void
  onExample: () => void
}

export function ReplayPage({ match, clips, onLoadClip, onExample, ...rest }: Props) {
  const { state, onState } = rest
  const names = useMemo(() => new Map(match.players.map((p) => [p.id, p.name])), [match.players])
  const name = (id: string) => names.get(id) ?? id
  const event = match.events.find((e) => e.id === state.eventId) ?? null
  const status = event && clips[event.id]
  const example = match.source === 'example'

  /** 点选死亡时递增。重选同一次也要重建画面，否则时间轴留在旧位置。 */
  const [picks, setPicks] = useState(0)

  const missing = event && !event.clip && !status ? event.id : null
  useEffect(() => {
    if (missing) onLoadClip(missing)
  }, [missing, onLoadClip])

  const matches = (f: Pick<ReplayState, 'player' | 'round'>) =>
    match.events.filter((e) => (f.player === null || e.victim === f.player) && (f.round === null || e.round === f.round))
  const visible = matches(state)
  const filter = (patch: Partial<Pick<ReplayState, 'player' | 'round'>>) => {
    const next = { ...state, ...patch }
    const found = matches(next)
    const keep = found.length === 0 || state.eventId === null || found.some((e) => e.id === state.eventId)
    onState(keep ? next : { ...next, eventId: found[0]!.id, relMs: -DEFAULT_LEAD_MS })
  }
  const rounds = [...new Set(match.events.map((e) => e.round))]

  return (
    <div className="replay">
      <div className="replay-head">
        <h1>{match.title}</h1>
        {example ? (
          <p className="tag">程序合成的示例，不是真实比赛</p>
        ) : (
          <p className="tag">试验性解析，请先和游戏内回放核对方向</p>
        )}
        <p className="source">
          <a href="#/import">{example ? '打开本地录像' : '换一份录像'}</a>
          {!example && <button className="link" onClick={onExample}>回到示例局</button>}
          {!example && event?.clip && <ExportClip clip={event.clip} />}
        </p>
      </div>

      {event?.clip ? (
        <Viewer key={`${event.id}/${picks}`} clip={event.clip} names={names} {...rest} />
      ) : (
        <section className="field blank" role="status">
          {!event && <p>先在右侧选自己的名字，再选一次死亡。</p>}
          {event && (!status || status === 'loading') && <p>正在读取第 {event.round} 回合这次死亡的轨迹……</p>}
          {event && status && status !== 'loading' && (
            <>
              <p className="error">{status.message}</p>
              <button onClick={() => onLoadClip(event.id)}>再试一次</button>
            </>
          )}
        </section>
      )}

      <section className="deaths">
        <h2>死亡记录</h2>
        <div className="filters">
          <label>
            玩家
            <select value={state.player ?? ''} onChange={(e) => filter({ player: e.target.value || null })}>
              <option value="">全部</option>
              {match.players
                .filter((p) => match.events.some((e) => e.victim === p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
            </select>
          </label>
          <label>
            回合
            <select value={state.round ?? ''} onChange={(e) => filter({ round: e.target.value ? Number(e.target.value) : null })}>
              <option value="">全部</option>
              {rounds.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </label>
        </div>
        <ul className="events">
          {visible.map((e) => (
            <li key={e.id}>
              <button
                aria-pressed={e.id === state.eventId}
                onClick={() => {
                  setPicks(picks + 1)
                  onState({ ...state, eventId: e.id, relMs: -DEFAULT_LEAD_MS })
                }}
              >
                <b>第 {e.round} 回合</b>
                <span>{describe(e.victim, e.killer, name)}</span>
                {e.note && <small>{e.note}</small>}
              </button>
            </li>
          ))}
          {visible.length === 0 && <li className="empty">这名玩家在这个回合没有死亡记录。</li>}
        </ul>
      </section>
    </div>
  )
}

/** 把一段轨迹带到手机上看。真实录像的内容只在用户主动点击并确认后导出。 */
function ExportClip({ clip }: { clip: ReplayClip }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <button className="link" onClick={() => setAsking(true)}>导出这一段</button>
  return (
    <>
      <span>含地图、回合与坐标，不含名字。</span>
      <button
        className="link"
        onClick={() => {
          downloadText('roundlab-clip.replay.json', serializeReplayFile([thinClip(clip)]))
          setAsking(false)
        }}
      >
        确认导出
      </button>
    </>
  )
}

const describe = (victim: string, killer: string | null, name: (id: string) => string) =>
  killer === null ? `${name(victim)} 死于环境伤害` : killer === victim ? `${name(victim)} 自己造成` : `${name(killer)} 击倒 ${name(victim)}`
