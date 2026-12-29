import { expect, test } from '@playwright/test'

test('生产构建里没有解析实验页', async ({ page }) => {
  await page.goto('/#/lab')
  await expect(page.getByRole('heading', { name: '解析实验' })).toHaveCount(0)
})

test('校准：零位移拒绝，两次不一致重来，一致后保存', async ({ page }) => {
  await page.goto('/#/settings')
  const pad = page.getByTestId('pad')
  const swipe = async (label: string, dx: number) => {
    await pad.getByRole('button', { name: label }).click()
    await expect(pad).toHaveAttribute('data-active', 'true')
    if (dx) await page.evaluate((v) => document.dispatchEvent(new MouseEvent('mousemove', { movementX: v })), dx)
    await page.mouse.down()
    await page.mouse.up()
    await expect(pad).toHaveAttribute('data-active', 'false')
  }
  await swipe('开始第一次', 0)
  await expect(pad).toContainText('没有收到水平位移')
  await swipe('开始第一次', 7200)
  await swipe('开始第二次', 9000)
  await expect(pad).toContainText('差得太多')
  await swipe('开始第一次', -7200)
  await swipe('开始第二次', -7300)
  await expect(pad).toContainText('校准完成')
  await page.reload()
  await expect(page.getByTestId('gain')).toContainText('转一圈 7200 个计数')
})

test('直接打开练习页时引导回示例局', async ({ page }) => {
  await page.goto('/#/drill')
  await expect(page.getByRole('heading', { name: '还没有选好角度' })).toBeVisible()
})

for (const route of ['', 'warmup', 'replay', 'settings', 'import'])
  test(`手机宽度不横向溢出：/${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/#/${route}`)
    await expect(page.locator('h1')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
