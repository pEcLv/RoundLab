import { useEffect, useRef, useState } from 'react'
import { fovFromHorizontal } from '../domain/angle'
import { gainFromTurn, verifyTurn } from '../domain/calibration'
import type { InputMode } from '../domain/score'
import { clearResults, countResults, CROSSHAIR_COLORS, DEFAULT_SETTINGS, type Settings } from '../storage/local'
import { lockPointer, unlockPointer } from '../trainer/pointer'
import { Crosshair } from '../ui/Crosshair'

type Props = { settings: Settings; onChange: (s: Settings) => void }
type Step =
  | { at: 'first'; message?: string }
  | { at: 'second'; gain: number; message?: string }
  | { at: 'done'; degrees: number }

function Calibration({ settings, onChange }: Props) {
  const pad = useRef<HTMLDivElement>(null)
  const readout = useRef<HTMLOutputElement>(null)
  const net = useRef(0)
  const [step, setStep] = useState<Step>({ at: 'first' })
  const [active, setActive] = useState(false)
  const [input, setInput] = useState<InputMode | null>(null)

  const finish = (dx: number) => {
    if (step.at === 'second') {
      const v = verifyTurn(step.gain, dx)
      if (v.ok) {
        onChange({ ...settings, degPerCount: step.gain, calibrated: true })
        setStep({ at: 'done', degrees: v.degrees })
      } else {
        setStep({ at: 'first', message: `第二次相当于转了 ${Math.round(v.degrees)}°，和第一次差得太多。请从第一次重新划。` })
      }
      return
    }
    const g = gainFromTurn(dx)
    setStep(g.ok ? { at: 'second', gain: g.degPerCount } : { at: 'first', message: g.message })
  }
  const finishRef = useRef(finish)
  finishRef.current = finish

  useEffect(() => {
    if (!active) return
    const el = pad.current
    let ended = false
    const move = (e: MouseEvent) => {
      net.current += e.movementX
      if (readout.current) readout.current.textContent = `${Math.abs(net.current)} 个计数`
    }
    const down = () => {
      if (ended) return
      ended = true
      unlockPointer()
      setActive(false)
      finishRef.current(net.current)
    }
    // Esc 或失焦：放弃这一次，不产生结果。
    const change = () => {
      if (document.pointerLockElement !== el) setActive(false)
    }
    document.addEventListener('mousemove', move)
    document.addEventListener('mousedown', down)
    document.addEventListener('pointerlockchange', change)
    window.addEventListener('blur', unlockPointer)
    return () => {
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mousedown', down)
      document.removeEventListener('pointerlockchange', change)
      window.removeEventListener('blur', unlockPointer)
    }
  }, [active])
  useEffect(() => unlockPointer, [])

  const begin = async () => {
    const r = await lockPointer(pad.current!)
    if (!r.ok) {
      setStep((s) => (s.at === 'done' ? { at: 'first', message: r.message } : { ...s, message: r.message }))
      return
    }
    net.current = 0
    setInput(r.input)
    setStep((s) => (s.at === 'done' ? { at: 'first' } : { ...s, message: undefined }))
    setActive(true)
  }

  return (
    <section>
      <h2>校准转身距离</h2>
      <p>按你在游戏里的习惯，把鼠标朝一个方向划过转身 360° 所需的距离。划两次，第二次用来核对。</p>
      <div ref={pad} className="pad" data-active={active} data-testid="pad">
        {active ? (
          <>
            <strong>{step.at === 'second' ? '第二次：再划同样的距离' : '第一次：划过一整圈的距离'}</strong>
            <output ref={readout}>0 个计数</output>
            <p>划完点一下左键。Esc 放弃。</p>
          </>
        ) : (
          <>
            {step.at === 'done' && (
              <strong role="status">校准完成，两次相差 {Math.abs(step.degrees - 360).toFixed(0)}°</strong>
            )}
            {step.at === 'second' && <strong role="status">第一次已记录，再划一次核对</strong>}
            {step.at !== 'done' && step.message && (
              <p className="error" role="alert">{step.message}</p>
            )}
            <button className="primary" onClick={begin}>
              {step.at === 'second' ? '开始第二次' : step.at === 'done' ? '重新校准' : '开始第一次'}
            </button>
          </>
        )}
      </div>
      <p className="hint" data-testid="gain">
        当前{settings.calibrated ? '' : '为默认值，'}转一圈 {Math.round(360 / settings.degPerCount)} 个计数。
        {input === 'adjusted' && '浏览器没有提供原始鼠标输入，系统的指针加速会影响手感，建议在系统设置里关闭。'}
        这只能接近你的习惯，不保证和游戏完全一致。
      </p>
    </section>
  )
}

export function SettingsPage({ settings, onChange }: Props) {
  const [saved, setSaved] = useState(countResults)
  const { crosshair } = settings
  const setCross = (patch: Partial<Settings['crosshair']>) => onChange({ ...settings, crosshair: { ...crosshair, ...patch } })
  const slider = (label: string, value: number, min: number, max: number, set: (v: number) => void, unit = '') => (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => set(Number(e.target.value))} />
      <output>
        {value}
        {unit}
      </output>
    </label>
  )

  return (
    <div className="settings">
      <h1>校准与设置</h1>
      <Calibration settings={settings} onChange={onChange} />
      <section>
        <h2>视场</h2>
        {slider('水平 FOV', settings.hFovDeg, 60, 130, (v) => onChange({ ...settings, hFovDeg: v }), '°')}
        <p className="hint">
          训练画面固定 16:9，对应垂直 {fovFromHorizontal(settings.hFovDeg).v.toFixed(1)}°。4:3 下的水平 90° 换算到 16:9 约为 106.26°。
        </p>
        <button onClick={() => onChange({ ...settings, hFovDeg: DEFAULT_SETTINGS.hFovDeg })}>恢复 106.26°</button>
      </section>
      <section>
        <h2>准星</h2>
        <div className="cross-edit">
          <div className="cross-preview">
            <Crosshair {...crosshair} />
          </div>
          <div>
            <div className="swatches" role="group" aria-label="准星颜色">
              {CROSSHAIR_COLORS.map((c, i) => (
                <button
                  key={c}
                  style={{ background: c }}
                  aria-label={['绿色', '黄色', '青色', '白色'][i]}
                  aria-pressed={crosshair.color === c}
                  onClick={() => setCross({ color: c })}
                />
              ))}
            </div>
            {slider('长度', crosshair.size, 2, 20, (size) => setCross({ size }))}
            {slider('间隙', crosshair.gap, 0, 12, (gap) => setCross({ gap }))}
            {slider('粗细', crosshair.thickness, 1, 5, (thickness) => setCross({ thickness }))}
          </div>
        </div>
      </section>
      <section>
        <h2>本机成绩</h2>
        <p>
          保存了 {saved} 组成绩，用于和下一次对比。更改校准或 FOV 后，新旧成绩会分开计算。
        </p>
        <button
          disabled={saved === 0}
          onClick={() => {
            clearResults()
            setSaved(0)
          }}
        >
          清空成绩
        </button>
      </section>
    </div>
  )
}
