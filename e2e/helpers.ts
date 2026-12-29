import { expect, type Page } from '@playwright/test'

export const SEED = 20260101
/** 与默认设置一致：每个鼠标计数 0.04°。 */
export const GAIN = 0.04

/** 固定随机种子，测试才能自己算出靶位。产品代码不为测试留后门。 */
export const fixSeed = (page: Page) =>
  page.addInitScript((seed) => {
    crypto.getRandomValues = ((a: Uint32Array) => a.fill(seed)) as typeof crypto.getRandomValues
  }, SEED)

/** 只留下测试派发的位移，屏蔽无界面 Chromium 锁定时自行补发的光标归位事件。 */
export const isolateMovement = (page: Page) =>
  page.addInitScript(() => {
    addEventListener('mousemove', (e) => e.isTrusted && document.pointerLockElement && e.stopImmediatePropagation(), true)
  })

/** 记录所有离开本站的请求，以及页面错误。 */
export const watch = (page: Page) => {
  const outside: string[] = []
  const errors: string[] = []
  page.on('request', (r) => {
    if (!/^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(r.url())) outside.push(r.url())
    if (r.method() !== 'GET') outside.push(`${r.method()} ${r.url()}`)
  })
  page.on('pageerror', (e) => errors.push(e.message))
  return () => {
    expect(outside).toEqual([])
    expect(errors).toEqual([])
  }
}

export const stage = (page: Page) => page.locator('.stage')

export const lockAndStart = async (page: Page, label = '锁定鼠标并开始') => {
  await page.getByRole('button', { name: label }).click()
  await expect(stage(page)).not.toHaveAttribute('data-phase', /idle|paused/)
}

/**
 * 按角度转动视角。无界面 Chromium 在锁定时会给每次真实移动补一个反向事件，累计为零，
 * 所以这里派发位移事件；真实鼠标位移由 input.spec.ts 在有界面模式下验证。
 */
export const turn = (page: Page, right: number, up: number) =>
  page.evaluate(
    ([dx, dy]) => document.dispatchEvent(new MouseEvent('mousemove', { movementX: dx, movementY: dy })),
    [right / GAIN, -up / GAIN] as const,
  )

export const fire = async (page: Page) => {
  await page.mouse.down()
  await page.mouse.up()
}
