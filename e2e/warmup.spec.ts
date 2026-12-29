import { expect, test } from '@playwright/test'
import { WarmupSession } from '../src/domain/session'
import { fire, fixSeed, isolateMovement, lockAndStart, SEED, stage, turn, watch } from './helpers'

test('首页两次点击进入热身，60 秒后出成绩并可同种子复练', async ({ page }) => {
  test.setTimeout(90_000)
  const verify = watch(page)
  await fixSeed(page)
  await isolateMovement(page)
  await page.goto('/')
  await page.getByRole('link', { name: '开始 60 秒热身' }).click()
  await lockAndStart(page)

  const shadow = new WarmupSession(SEED)
  shadow.start(0)
  const first = shadow.target!
  let aim = { right: 0, up: 0 }
  const shootNext = async (n: number) => {
    const t = shadow.target!
    await turn(page, t.right - aim.right, t.up - aim.up)
    aim = t
    await fire(page)
    shadow.press(n, t)
    shadow.release()
  }
  for (let i = 1; i <= 6; i++) await shootNext(i)
  await turn(page, 20, 0)
  await fire(page)
  await turn(page, -20, 0)
  await expect(page.locator('.hud')).toContainText('命中 6')
  await expect(page.locator('.hud')).toContainText('准确率 86%')

  // 锁定丢失即暂停并停表，恢复后回到正前方，靶不变
  await page.evaluate(() => document.exitPointerLock())
  await expect(page.getByRole('heading', { name: '已暂停' })).toBeVisible()
  await lockAndStart(page, '继续')
  aim = { right: 0, up: 0 }
  await shootNext(7)
  await expect(page.locator('.hud')).toContainText('命中 7')

  const result = page.getByTestId('warmup-result')
  await expect(result).toBeVisible({ timeout: 65_000 })
  await expect(result).toContainText('88%')
  await expect(page.locator('.stats dd')).toHaveText(['7', '88%', '8'])
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull()

  await page.getByRole('button', { name: '同一组靶位再练' }).click()
  await lockAndStart(page)
  await turn(page, first.right, first.up)
  await fire(page)
  await expect(page.locator('.hud')).toContainText('命中 1')
  verify()
})

test('窗口失焦时暂停', async ({ page }) => {
  await page.goto('/#/warmup')
  await lockAndStart(page)
  await page.evaluate(() => dispatchEvent(new Event('blur')))
  await expect(stage(page)).toHaveAttribute('data-phase', 'paused')
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull()
})
