import { expect, test } from '@playwright/test'
import { GAIN, stage } from './helpers'

test('真实鼠标位移经指针锁定后按增益转动', async ({ page, headless }) => {
  test.skip(headless !== false, '无界面 Chromium 的锁定位移累计为零，用 --headed 运行')
  await page.goto('/#/replay')
  await expect(page.getByTestId('drill-card')).toContainText('向右 12.0°')
  await page.getByRole('button', { name: '练这个角度' }).click()
  const button = page.getByRole('button', { name: '锁定鼠标并开始' })
  const box = (await button.boundingBox())!
  const x = Math.round(box.x + 20)
  const y = Math.round(box.y + 20)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.up()
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  await page.mouse.move(x + 12 / GAIN, y - 2 / GAIN, { steps: 12 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator('.hud')).toContainText('命中 1')
})
