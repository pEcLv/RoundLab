import type { InputMode } from '../domain/score'

export type LockResult = { ok: true; input: InputMode } | { ok: false; message: string }

const waitForLock = (el: HTMLElement): Promise<void> =>
  new Promise((resolve, reject) => {
    const done = () => {
      document.removeEventListener('pointerlockchange', change)
      document.removeEventListener('pointerlockerror', fail)
    }
    const change = () => {
      if (document.pointerLockElement !== el) return
      done()
      resolve()
    }
    const fail = () => {
      done()
      reject(new Error('pointerlockerror'))
    }
    document.addEventListener('pointerlockchange', change)
    document.addEventListener('pointerlockerror', fail)
  })

const request = async (el: HTMLElement, raw: boolean): Promise<void> => {
  const locked = waitForLock(el)
  locked.catch(() => {})
  const result: Promise<void> | undefined = raw
    ? el.requestPointerLock({ unadjustedMovement: true })
    : el.requestPointerLock()
  // 有 Promise 时只认 Promise：Chrome 会在拒绝之后才派发 pointerlockerror，
  // 那个迟到的事件会被紧接着的降级请求误当成自己的失败。
  if (result) return result
  // 旧实现返回 undefined 并忽略参数，只能依赖事件，也无法确认是否为原始位移。
  await locked
  if (raw) throw new DOMException('no promise', 'NotSupportedError')
}

const errorName = (e: unknown) => (e instanceof DOMException ? e.name : '')

/** 平台一旦表示不支持原始位移就不再试。Chrome 会限制短时间内的锁定次数，每次多试一遍会更快撞上限制。 */
let rawUnsupported = false

/** 先请求未经系统加速的位移，平台不支持时降级为普通锁定，并如实返回所用方式。 */
const acquire = async (el: HTMLElement): Promise<InputMode> => {
  if (!rawUnsupported) {
    try {
      await request(el, true)
      return 'raw'
    } catch (e) {
      if (errorName(e) !== 'NotSupportedError') throw e
      rawUnsupported = true
    }
  }
  if (document.pointerLockElement !== el) await request(el, false)
  return 'adjusted'
}

/** 刚按过 Esc 或连续锁定太频繁时，Chrome 会拒绝约一秒。略等再试一次，用户不必重复点击。 */
const RETRY_MS = 1300

export const lockPointer = async (el: HTMLElement): Promise<LockResult> => {
  if (!('requestPointerLock' in el)) return { ok: false, message: '这个浏览器不支持锁定鼠标，请用桌面版 Chrome 或 Edge。' }
  for (const last of [false, true]) {
    try {
      return { ok: true, input: await acquire(el) }
    } catch (e) {
      // 页面只给出可操作的提示，浏览器的原话留在控制台，便于用户反馈和自动检查定位。
      console.warn('pointer lock refused:', errorName(e), e instanceof Error ? e.message : e)
      if (last || !['NotAllowedError', 'SecurityError'].includes(errorName(e))) break
      await new Promise((r) => setTimeout(r, RETRY_MS))
    }
  }
  return { ok: false, message: '浏览器没有锁定鼠标，请等一两秒再点一次。' }
}

export const unlockPointer = (): void => {
  if (document.pointerLockElement) document.exitPointerLock()
}
