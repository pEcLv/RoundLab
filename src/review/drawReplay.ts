import { RAD, wrap180 } from '../domain/angle'
import type { Frame, ReplayClip } from '../domain/schema'

const C = {
  bg: '#f7f9f8', grid: '#dbe4e3', gridStrong: '#bfcdcc', ink: '#14252b', mute: '#5a6d73', me: '#0b6e69', foe: '#c73e0a', other: '#8b9ba0',
}
const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif'
const NUM = `"Bahnschrift","DIN Alternate",${FONT}`

export type Bounds = { cx: number; cy: number; span: number }

export const clipBounds = (clip: ReplayClip): Bounds => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const f of clip.frames)
    for (const { pos: [x, y] } of f.players) {
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, span: Math.max(x1 - x0, (y1 - y0) * 1.5, 200) * 1.22 }
}

/** 俯视投影，两轴等比，+Y 朝上。 */
export const drawReplay = (
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: ReplayClip,
  frame: Frame | null,
  bounds: Bounds,
  names: Map<string, string>,
  /** 当前时间落在数据缺口里，画面只是缺口前的最后一帧。 */
  stale: boolean,
): void => {
  const k = Math.min(w / bounds.span, (h * 1.5) / bounds.span)
  const px = (x: number) => w / 2 + (x - bounds.cx) * k
  const py = (y: number) => h / 2 - (y - bounds.cy) * k
  g.fillStyle = C.bg
  g.fillRect(0, 0, w, h)

  // 范围很大时放宽网格，避免画出成千条挤在一起的线
  let step = 100
  while (step * k < 8) step *= 5
  const left = Math.ceil((bounds.cx - w / 2 / k) / step) * step
  const bottom = Math.ceil((bounds.cy - h / 2 / k) / step) * step
  g.lineWidth = 1
  const rule = (v: number, vertical: boolean) => {
    g.strokeStyle = v % (step * 5) === 0 ? C.gridStrong : C.grid
    g.beginPath()
    const p = Math.round(vertical ? px(v) : py(v)) + 0.5
    if (vertical) g.moveTo(p, 0), g.lineTo(p, h)
    else g.moveTo(0, p), g.lineTo(w, p)
    g.stroke()
  }
  for (let x = left; px(x) < w; x += step) rule(x, true)
  for (let y = bottom; py(y) > 0; y += step) rule(y, false)

  // 比例尺与坐标轴方向
  g.font = `12px ${NUM}`
  g.fillStyle = g.strokeStyle = C.mute
  g.lineWidth = 1.5
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  const sx = 16
  const sy = h - 18
  g.beginPath()
  g.moveTo(sx, sy - 4), g.lineTo(sx, sy + 4)
  g.moveTo(sx, sy), g.lineTo(sx + 200 * k, sy)
  g.moveTo(sx + 200 * k, sy - 4), g.lineTo(sx + 200 * k, sy + 4)
  g.stroke()
  g.fillText('200 单位', sx + 200 * k + 8, sy)
  const ax = w - 56
  const ay = h - 20
  g.beginPath()
  g.moveTo(ax, ay - 30), g.lineTo(ax, ay), g.lineTo(ax + 30, ay)
  g.moveTo(ax - 4, ay - 25), g.lineTo(ax, ay - 31), g.lineTo(ax + 4, ay - 25)
  g.moveTo(ax + 25, ay - 4), g.lineTo(ax + 31, ay), g.lineTo(ax + 25, ay + 4)
  g.stroke()
  g.fillText('+Y', ax - 24, ay - 26)
  g.fillText('+X', ax + 35, ay)

  if (!frame) return
  const { victim, killer } = clip.event
  const me = frame.players.find((p) => p.id === victim)
  const foe = killer ? frame.players.find((p) => p.id === killer) : undefined

  // 量角：死者朝向、指向击杀者的连线，以及两者之间的夹角
  if (!stale && me?.alive && me.yawDeg !== undefined) {
    const mx = px(me.pos[0])
    const my = py(me.pos[1])
    const face = me.yawDeg * RAD
    const reach = 150
    g.strokeStyle = C.me
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(mx, my), g.lineTo(mx + Math.cos(face) * reach, my - Math.sin(face) * reach)
    g.stroke()
    if (foe) {
      const to = Math.atan2(foe.pos[1] - me.pos[1], foe.pos[0] - me.pos[0])
      g.strokeStyle = C.foe
      g.setLineDash([5, 5])
      g.beginPath()
      g.moveTo(mx, my), g.lineTo(px(foe.pos[0]), py(foe.pos[1]))
      g.stroke()
      g.setLineDash([])
      const right = wrap180(me.yawDeg - to / RAD)
      if (Math.abs(right) >= 0.5) {
        const r = 84
        g.strokeStyle = C.ink
        g.beginPath()
        g.arc(mx, my, r, -face, -to, right < 0)
        g.stroke()
        const mid = face - (right / 2) * RAD
        const label = `${Math.abs(right).toFixed(1)}°`
        const lx = mx + Math.cos(mid) * (r + 26)
        const ly = my - Math.sin(mid) * (r + 26)
        g.font = `600 14px ${NUM}`
        g.textAlign = 'center'
        g.lineWidth = 4
        g.strokeStyle = C.bg
        g.strokeText(label, lx, ly)
        g.fillStyle = C.ink
        g.fillText(label, lx, ly)
      }
    }
  }

  g.globalAlpha = stale ? 0.4 : 1
  for (const p of [...frame.players].sort((a) => (a.id === victim || a.id === killer ? 1 : -1))) {
    const x = px(p.pos[0])
    const y = py(p.pos[1])
    const color = p.id === victim ? C.me : p.id === killer ? C.foe : C.other
    g.strokeStyle = g.fillStyle = color
    if (p.alive) {
      if (p.yawDeg !== undefined) {
        const a = -p.yawDeg * RAD
        g.beginPath()
        g.moveTo(x + Math.cos(a) * 17, y + Math.sin(a) * 17)
        g.lineTo(x + Math.cos(a + 0.75) * 10, y + Math.sin(a + 0.75) * 10)
        g.lineTo(x + Math.cos(a - 0.75) * 10, y + Math.sin(a - 0.75) * 10)
        g.fill()
      }
      g.beginPath()
      g.arc(x, y, 8, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = 2
      g.strokeStyle = C.bg
      g.stroke()
    } else {
      g.lineWidth = 4
      g.beginPath()
      g.moveTo(x - 8, y - 8), g.lineTo(x + 8, y + 8)
      g.moveTo(x + 8, y - 8), g.lineTo(x - 8, y + 8)
      g.stroke()
    }
    const dz = me && p.id !== victim ? Math.round(p.pos[2] - me.pos[2]) : 0
    const text = `${names.get(p.id) ?? p.id}${Math.abs(dz) >= 16 ? `  ${dz > 0 ? '高' : '低'} ${Math.abs(dz)}` : ''}`
    g.font = `13px ${FONT}`
    g.textAlign = 'center'
    g.lineWidth = 4
    g.strokeStyle = C.bg
    g.strokeText(text, x, y + 24)
    g.fillStyle = p.id === victim || p.id === killer ? color : C.mute
    g.fillText(text, x, y + 24)
  }
  g.globalAlpha = 1
  if (stale) {
    g.font = `600 14px ${FONT}`
    g.textAlign = 'center'
    g.fillStyle = C.ink
    g.fillText('这段时间没有数据，图上是缺口前的最后位置', w / 2, 48)
  }
}
