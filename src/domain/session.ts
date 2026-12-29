import { angleBetween, isHit, wrap180, type Aim } from './angle'
import { createRandom } from './random'
import type { Drill } from './schema'
import { summarizeAngle, summarizeWarmup, type AngleSummary, type Trial, type WarmupSummary } from './score'

export type Phase = 'idle' | 'waiting' | 'live' | 'feedback' | 'paused' | 'done'
export type Target = Aim & { radius: number }
export type LastShot = { hit: boolean; aim: Aim }

/** 训练状态机。时间与瞄准方向由外部传入，不接触 DOM、渲染或录像。 */
export interface TrainerSession {
  readonly phase: Phase
  readonly target: Target | null
  /** 为真时忽略鼠标位移，避免亮靶前先瞄好已知角度。 */
  readonly aimLocked: boolean
  /** 每次递增都要求画面回到正前方。 */
  readonly resets: number
  readonly lastShot: LastShot | null
  start(now: number): void
  /** 每个渲染帧调用一次。亮靶只发生在这里，保证计时从画面出现靶开始。 */
  tick(now: number): void
  press(now: number, aim: Aim): void
  release(): void
  pause(now: number): void
  resume(now: number): void
}

export const DELAY_MIN_MS = 400
export const DELAY_MAX_MS = 1000
export const FEEDBACK_MS = 650

export class AngleSession implements TrainerSession {
  phase: Phase = 'idle'
  resets = 0
  lastShot: LastShot | null = null
  /** 本次等待中点早了，界面据此提示。 */
  early = false
  readonly trials: Trial[] = []
  private readonly random: () => number
  private held = false
  private until = 0
  private shownAt = 0

  constructor(readonly drill: Drill) {
    this.random = createRandom(drill.seed)
  }

  get target(): Target | null {
    return this.phase === 'live' || this.phase === 'feedback'
      ? { right: this.drill.rightDeg, up: this.drill.upDeg, radius: this.drill.radiusDeg }
      : null
  }

  get aimLocked(): boolean {
    return this.phase !== 'live'
  }

  start(now: number): void {
    if (this.phase === 'idle') this.arm(now)
  }

  tick(now: number): void {
    if (this.phase === 'waiting' && now >= this.until) {
      this.phase = 'live'
      this.shownAt = now
      this.early = false
    } else if (this.phase === 'live' && now - this.shownAt >= this.drill.timeoutMs) {
      this.record({ outcome: 'timeout' }, now)
    } else if (this.phase === 'feedback' && now >= this.until) {
      this.next(now)
    }
  }

  press(now: number, aim: Aim): void {
    if (this.held) return
    this.held = true
    if (this.phase === 'waiting' || (this.phase === 'live' && now < this.shownAt)) {
      this.early = true
      return
    }
    if (this.phase !== 'live') return
    const timeMs = now - this.shownAt
    if (timeMs >= this.drill.timeoutMs) {
      this.record({ outcome: 'timeout' }, now)
      return
    }
    const target = { right: this.drill.rightDeg, up: this.drill.upDeg }
    const hit = isHit(aim, target, this.drill.radiusDeg)
    this.lastShot = { hit, aim }
    // 视角可以朝任一方向转过整圈，偏差按最短角度算，与命中判定一致。
    const errRight = wrap180(aim.right - target.right)
    this.record({ outcome: hit ? 'hit' : 'miss', timeMs, errRight, errUp: aim.up - target.up }, now)
  }

  release(): void {
    this.held = false
  }

  /** 未出结果的当前次作废，恢复后重开。已经出结果的一次不重复计。 */
  pause(now: number): void {
    if (this.phase === 'idle' || this.phase === 'paused' || this.phase === 'done') return
    if (this.phase === 'feedback' && this.trials.length >= this.drill.trials) {
      this.next(now)
      return
    }
    this.phase = 'paused'
    this.held = false
    this.early = false
    this.lastShot = null
  }

  resume(now: number): void {
    if (this.phase === 'paused') this.arm(now)
  }

  summary(): AngleSummary {
    return summarizeAngle(this.trials)
  }

  private arm(now: number): void {
    this.phase = 'waiting'
    this.early = false
    this.lastShot = null
    this.resets++
    this.until = now + DELAY_MIN_MS + this.random() * (DELAY_MAX_MS - DELAY_MIN_MS)
  }

  private record(trial: Trial, now: number): void {
    this.trials.push(trial)
    this.phase = 'feedback'
    this.until = now + FEEDBACK_MS
  }

  private next(now: number): void {
    if (this.trials.length >= this.drill.trials) this.phase = 'done'
    else this.arm(now)
  }
}

export const WARMUP_MS = 60_000
export const WARMUP_RADIUS = 1.6
const WARMUP_RIGHT = 26
const WARMUP_UP = 11
const WARMUP_MIN_STEP = 8

export class WarmupSession implements TrainerSession {
  phase: Phase = 'idle'
  resets = 0
  lastShot: LastShot | null = null
  shots = 0
  hits = 0
  readonly aimLocked = false
  private readonly random: () => number
  private current: Target
  private held = false
  private elapsed = 0
  private since = 0

  constructor(readonly seed: number) {
    this.random = createRandom(seed)
    this.current = this.pick({ right: 0, up: 0 })
  }

  get target(): Target | null {
    return this.phase === 'live' ? this.current : null
  }

  remainingMs(now: number): number {
    const used = this.elapsed + (this.phase === 'live' ? Math.max(0, now - this.since) : 0)
    return Math.max(0, WARMUP_MS - used)
  }

  start(now: number): void {
    if (this.phase !== 'idle') return
    this.resets++
    this.phase = 'live'
    this.since = now
  }

  tick(now: number): void {
    if (this.phase === 'live' && this.remainingMs(now) <= 0) this.phase = 'done'
  }

  press(now: number, aim: Aim): void {
    if (this.held) return
    this.held = true
    this.tick(now)
    if (this.phase !== 'live') return
    const hit = isHit(aim, this.current, this.current.radius)
    this.shots++
    this.lastShot = { hit, aim }
    if (hit) {
      this.hits++
      this.current = this.pick(this.current)
    }
  }

  release(): void {
    this.held = false
  }

  /** 暂停停表并保留当前靶，恢复后画面回到正前方，重打这一个。 */
  pause(now: number): void {
    if (this.phase !== 'live') return
    this.elapsed += Math.max(0, now - this.since)
    this.phase = 'paused'
    this.held = false
    this.lastShot = null
  }

  resume(now: number): void {
    if (this.phase !== 'paused') return
    this.phase = 'live'
    this.since = now
    this.resets++
  }

  summary(): WarmupSummary {
    return summarizeWarmup(this.shots, this.hits)
  }

  private pick(from: Aim): Target {
    for (;;) {
      const next = {
        right: (this.random() * 2 - 1) * WARMUP_RIGHT,
        up: (this.random() * 2 - 1) * WARMUP_UP,
        radius: WARMUP_RADIUS,
      }
      if (angleBetween(from, next) >= WARMUP_MIN_STEP) return next
    }
  }
}
