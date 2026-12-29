import * as THREE from 'three'
import { applyMovement, direction, RAD, VIEW_ASPECT, type Aim } from '../domain/angle'
import type { InputMode } from '../domain/score'
import type { Phase, TrainerSession } from '../domain/session'
import { lockPointer, unlockPointer } from './pointer'

export type EngineOptions = {
  canvas: HTMLCanvasElement
  session: TrainerSession
  degPerCount: number
  vFovDeg: number
  onPhase: (phase: Phase) => void
  /** 每个渲染帧调用，直接写 DOM，不经过 React。 */
  onFrame: (now: number) => void
}

const SCENE = { bg: 0x22353c, near: 0x6d8a92, far: 0x3a525a, target: 0xff6b35, core: 0xfff4ec, hit: 0x7fe0c3, miss: 0xffd166 }
const TARGET_DISTANCE = 14
const FLOOR = -1.6

const place = (o: THREE.Object3D, aim: Aim, distance: number) => {
  const [x, y, z] = direction(aim)
  o.position.set(x * distance, y * distance, -z * distance)
}

/** 原创场地：一面摊开的量角器。地面弧线每 5° 一格，每 15° 一条长格。 */
const createField = (): THREE.Object3D => {
  const group = new THREE.Group()
  const line = (points: number[], color: number) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color })))
  }
  const at = (deg: number, r: number) => [Math.sin(deg * RAD) * r, FLOOR, -Math.cos(deg * RAD) * r]
  const minor: number[] = []
  const major: number[] = []
  const arcs: number[] = []
  for (let d = -180; d < 180; d += 5) {
    const long = d % 15 === 0
    ;(long ? major : minor).push(...at(d, long ? 5 : 17), ...at(d, long ? 22 : 18.4))
  }
  for (const r of [5, 11, 18.4, 22]) for (let d = 0; d < 360; d += 2) arcs.push(...at(d, r), ...at(d + 2, r))
  line(minor, SCENE.near)
  line(arcs, SCENE.far)
  line(major, SCENE.far)
  return group
}

export class RangeEngine {
  aim: Aim = { right: 0, up: 0 }
  input: InputMode | null = null
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly target: THREE.Group
  private readonly marker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private readonly observer: ResizeObserver
  private raf = 0
  private phase: Phase
  private resets = 0
  private lastFrame = 0
  private readonly intervals: number[] = []
  private locking = false
  private disposed = false

  constructor(private readonly o: EngineOptions) {
    this.phase = o.session.phase
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.scene.background = new THREE.Color(SCENE.bg)
    this.camera = new THREE.PerspectiveCamera(o.vFovDeg, VIEW_ASPECT, 0.1, 60)
    this.camera.rotation.order = 'YXZ'
    this.scene.add(createField())

    // 不参与深度测试，低处的靶不会被地面线遮住。
    const ball = (radius: number, color: number, order: number) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 48, 32),
        new THREE.MeshBasicMaterial({ color, depthTest: false }),
      )
      m.renderOrder = order
      return m
    }
    this.target = new THREE.Group()
    this.target.add(ball(1, SCENE.target, 1), ball(0.34, SCENE.core, 2))
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.075, 0.12, 24),
      new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }),
    )
    this.marker.renderOrder = 3
    this.target.visible = this.marker.visible = false
    this.scene.add(this.target, this.marker)

    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(o.canvas)
    this.resize()

    document.addEventListener('mousemove', this.onMove)
    document.addEventListener('mousedown', this.onDown)
    document.addEventListener('mouseup', this.onUp)
    document.addEventListener('pointerlockchange', this.onLockChange)
    document.addEventListener('visibilitychange', this.onHide)
    window.addEventListener('blur', this.onBlur)
    this.raf = requestAnimationFrame(this.frame)
  }

  /** 首次进入或暂停后继续。返回空字符串表示成功，否则是可直接展示的原因。 */
  async go(): Promise<string> {
    if (this.locking) return ''
    this.locking = true
    const r = await lockPointer(this.o.canvas)
    this.locking = false
    if (this.disposed) {
      unlockPointer()
      return ''
    }
    if (!r.ok) return r.message
    if (!this.active) return '鼠标锁定已解除，请再点一次。'
    this.input = r.input
    const now = performance.now()
    this.o.session.start(now)
    this.o.session.resume(now)
    this.lastFrame = 0
    this.sync()
    return ''
  }

  /** 训练期间渲染帧间隔的 95 分位，用于性能记录。样本不足返回 null。 */
  frameP95(): number | null {
    if (this.intervals.length < 30) return null
    const s = [...this.intervals].sort((a, b) => a - b)
    return s[Math.floor(s.length * 0.95)]!
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.observer.disconnect()
    document.removeEventListener('mousemove', this.onMove)
    document.removeEventListener('mousedown', this.onDown)
    document.removeEventListener('mouseup', this.onUp)
    document.removeEventListener('pointerlockchange', this.onLockChange)
    document.removeEventListener('visibilitychange', this.onHide)
    window.removeEventListener('blur', this.onBlur)
    unlockPointer()
    this.scene.traverse((n) => {
      if (n instanceof THREE.Mesh || n instanceof THREE.LineSegments) {
        n.geometry.dispose()
        ;(n.material as THREE.Material).dispose()
      }
    })
    this.renderer.dispose()
  }

  private get active(): boolean {
    return document.pointerLockElement === this.o.canvas
  }

  private readonly onMove = (e: MouseEvent) => {
    if (!this.active || this.o.session.aimLocked) return
    this.aim = applyMovement(this.aim, e.movementX, e.movementY, this.o.degPerCount)
  }

  private readonly onDown = (e: MouseEvent) => {
    if (!this.active || e.button !== 0) return
    // 事件时间与 performance.now() 同一时基，不受主线程排队影响。
    this.o.session.press(e.timeStamp, this.aim)
    this.sync()
  }

  private readonly onUp = (e: MouseEvent) => {
    if (e.button === 0) this.o.session.release()
  }

  private readonly onLockChange = () => {
    if (!this.active) this.pause()
  }

  private readonly onBlur = () => {
    this.pause()
    unlockPointer()
  }

  private readonly onHide = () => {
    if (document.visibilityState === 'hidden') this.onBlur()
  }

  private pause(): void {
    this.o.session.pause(performance.now())
    this.sync()
  }

  private sync(): void {
    const { session } = this.o
    if (session.resets !== this.resets) {
      this.resets = session.resets
      this.aim = { right: 0, up: 0 }
    }
    if (session.phase !== this.phase) {
      this.phase = session.phase
      if (this.phase === 'done') unlockPointer()
      this.o.onPhase(this.phase)
    }
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.o.canvas
    if (w && h) this.renderer.setSize(w, h, false)
  }

  private readonly frame = () => {
    this.raf = requestAnimationFrame(this.frame)
    const now = performance.now()
    const { session } = this.o
    if (this.active) {
      if (this.lastFrame) this.intervals.push(now - this.lastFrame)
      this.lastFrame = now
    }
    session.tick(now)
    this.sync()

    this.camera.rotation.set(this.aim.up * RAD, -this.aim.right * RAD, 0)
    const t = session.target
    this.target.visible = t !== null
    if (t) {
      place(this.target, t, TARGET_DISTANCE)
      // 球体轮廓的张角恰好等于判定用的靶半径。
      this.target.scale.setScalar(TARGET_DISTANCE * Math.sin(t.radius * RAD))
    }
    const shot = session.lastShot
    this.marker.visible = shot !== null
    if (shot) {
      place(this.marker, shot.aim, TARGET_DISTANCE - 1)
      this.marker.lookAt(0, 0, 0)
      this.marker.material.color.setHex(shot.hit ? SCENE.hit : SCENE.miss)
    }
    this.renderer.render(this.scene, this.camera)
    this.o.onFrame(now)
  }
}
