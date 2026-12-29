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

/** 先请求未经系统加速的位移，平台不支持时降级为普通锁定，并如实返回所用方式。 */
export const lockPointer = async (el: HTMLElement): Promise<LockResult> => {
  if (!('requestPointerLock' in el)) return { ok: false, message: '这个浏览器不支持锁定鼠标，请用桌面版 Chrome 或 Edge。' }
  try {
    await request(el, true)
    return { ok: true, input: 'raw' }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotSupportedError') {
      try {
        if (document.pointerLockElement !== el) await request(el, false)
        return { ok: true, input: 'adjusted' }
      } catch {
        /* 落到统一提示 */
      }
    }
    return { ok: false, message: '浏览器没有锁定鼠标。刚按过 Esc 时需要等一两秒，再点一次即可。' }
  }
}

export const unlockPointer = (): void => {
  if (document.pointerLockElement) document.exitPointerLock()
}
