import { fovFromHorizontal } from '../domain/angle'
import { createDrill, DEFAULT_LEAD_MS } from '../domain/sample'
import { createExampleMatch } from '../example/exampleMatch'
import type { Settings } from '../storage/local'
import { turnRight, turnUp } from '../ui/format'

const polar = (deg: number, r: number): [number, number] => {
  const a = ((deg - 90) * Math.PI) / 180
  return [Math.cos(a) * r, Math.sin(a) * r]
}

/** 首页图示用的就是示例局第一个事件算出的角度。 */
function Protractor({ rightDeg, upDeg }: { rightDeg: number; upDeg: number }) {
  const R = 210
  const ticks = Array.from({ length: 37 }, (_, i) => i * 5 - 90)
  const [tx, ty] = polar(rightDeg, R - 58)
  const [ax, ay] = polar(rightDeg, R + 6)
  const [sx, sy] = polar(0, 96)
  const [ex, ey] = polar(rightDeg, 96)
  return (
    <figure className="protractor">
      <svg viewBox="-250 -250 500 282" role="img" aria-label={`转枪示意：${turnRight(rightDeg)}，${turnUp(upDeg)}`}>
        {ticks.map((d) => {
          const long = d % 15 === 0
          const [x1, y1] = polar(d, R)
          const [x2, y2] = polar(d, R - (long ? 18 : 9))
          const [lx, ly] = polar(d, R + 18)
          return (
            <g key={d}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} className={long ? 'tick long' : 'tick'} />
              {d % 30 === 0 && (
                <text x={lx} y={ly} className="tick-label">
                  {Math.abs(d)}
                </text>
              )}
            </g>
          )
        })}
        <path d={`M${-R} 0A${R} ${R} 0 0 1 ${R} 0Z`} className="dial" />
        <line x1={0} y1={0} x2={0} y2={-R + 24} className="ray-face" />
        <line x1={0} y1={0} x2={ax} y2={ay} className="ray-foe" />
        <path d={`M${sx} ${sy}A96 96 0 0 ${rightDeg > 0 ? 1 : 0} ${ex} ${ey}`} className="sweep" />
        <circle cx={tx} cy={ty} r={11} className="dial-target" />
        <circle r={7} className="dial-me" />
      </svg>
      <figcaption>
        <strong>
          {turnRight(rightDeg)}，{turnUp(upDeg)}
        </strong>
        <span>示例局第 2 回合，死亡前 1 秒，准星离对手还差这么多。</span>
      </figcaption>
    </figure>
  )
}

const { clip: sample } = createExampleMatch().events[0]!
const sampleDrill = createDrill(sample, sample.event.tMs - DEFAULT_LEAD_MS, { fov: fovFromHorizontal(130), radiusDeg: 1, seed: 0 })

export function HomePage({ settings, onExample }: { settings: Settings; onExample: () => void }) {
  return (
    <div className="home">
      <section>
        <h1>
          把上次没转到位的那一枪，
          <br />
          再打十次。
        </h1>
        <p className="lead">从回放里挑一次死亡，算出当时准星和对手差多少度，然后在靶场里练同一个角度。</p>
        <div className="entries">
          <a className="button primary big" href="#/warmup">
            开始 60 秒热身
          </a>
          <a className="button big" href="#/replay" onClick={onExample}>
            体验示例局
          </a>
          <a className="button big" href="#/import">
            复盘本地录像
          </a>
        </div>
        <p>
          有人发给你挑战文件？<a href="#/challenge">打开挑战</a>
        </p>
        <p className="hint">不用登录。设置、成绩和录像都只留在这台电脑上。</p>
        {!settings.calibrated && (
          <p className="hint">
            还没校准转身距离，手感会和你的习惯不同。<a href="#/settings">去校准</a>，约半分钟。
          </p>
        )}
      </section>
      {sampleDrill.ok && <Protractor rightDeg={sampleDrill.drill.rightDeg} upDeg={sampleDrill.drill.upDeg} />}
    </div>
  )
}
