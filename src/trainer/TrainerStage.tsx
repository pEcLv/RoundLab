import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fovFromHorizontal } from '../domain/angle'
import type { InputMode } from '../domain/score'
import type { Phase, TrainerSession } from '../domain/session'
import type { Settings } from '../storage/local'
import { Crosshair } from '../ui/Crosshair'
import { RangeEngine } from './engine'

export type RunInfo = { input: InputMode; frameP95: number | null }
export type Hud = { left: string; center: string; right: string }

type Props<S extends TrainerSession> = {
  session: S
  settings: Settings
  intro: ReactNode
  hud: (session: S, now: number) => Hud
  onDone: (session: S, info: RunInfo) => void
  onQuit: () => void
}

export function TrainerStage<S extends TrainerSession>({ session, settings, intro, hud, onDone, onQuit }: Props<S>) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const left = useRef<HTMLSpanElement>(null)
  const center = useRef<HTMLSpanElement>(null)
  const right = useRef<HTMLSpanElement>(null)
  const engine = useRef<RangeEngine | null>(null)
  const [phase, setPhase] = useState<Phase>(session.phase)
  const [error, setError] = useState('')
  const [locking, setLocking] = useState(false)
  const callbacks = useRef({ hud, onDone })
  callbacks.current = { hud, onDone }

  useEffect(() => {
    const slots = [left.current!, center.current!, right.current!] as const
    const put = (el: HTMLElement, text: string) => {
      if (el.textContent !== text) el.textContent = text
    }
    let e: RangeEngine
    try {
      e = new RangeEngine({
        canvas: canvas.current!,
        session,
        degPerCount: settings.degPerCount,
        vFovDeg: fovFromHorizontal(settings.hFovDeg).v,
        onPhase: (p) => {
          setPhase(p)
          if (p === 'done') callbacks.current.onDone(session, { input: e.input ?? 'adjusted', frameP95: e.frameP95() })
        },
        onFrame: (now) => {
          const h = callbacks.current.hud(session, now)
          put(slots[0], h.left)
          put(slots[1], h.center)
          put(slots[2], h.right)
        },
      })
    } catch {
      setError('这个浏览器没能启动 WebGL，训练画面打不开。请检查硬件加速是否开启。')
      return
    }
    engine.current = e
    return () => {
      engine.current = null
      e.dispose()
    }
  }, [session, settings.degPerCount, settings.hFovDeg])

  const go = async () => {
    setError('')
    setLocking(true)
    setError((await engine.current?.go()) ?? '')
    setLocking(false)
  }
  const covered = phase === 'idle' || phase === 'paused'

  return (
    <div className="stage" data-phase={phase}>
      <canvas ref={canvas} aria-label="训练画面" />
      {!covered && <Crosshair {...settings.crosshair} />}
      <div className="hud" hidden={covered}>
        <span ref={left} />
        <span ref={center} role="status" />
        <span ref={right} />
      </div>
      {covered && (
        <div className="stage-cover">
          {phase === 'idle' ? intro : <h2>已暂停</h2>}
          {phase === 'paused' && <p>当前这一次会从头来过，已完成的不受影响。</p>}
          <div className="row">
            <button className="primary" onClick={go} disabled={locking} autoFocus>
              {locking ? '正在锁定鼠标' : phase === 'idle' ? '锁定鼠标并开始' : '继续'}
            </button>
            {phase === 'paused' && <button onClick={onQuit}>结束这一组</button>}
          </div>
          <p className="hint">左键开枪，Esc 暂停。</p>
          <p className="coarse-only">训练需要电脑和鼠标，手机上可以先看示例局。</p>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  )
}
