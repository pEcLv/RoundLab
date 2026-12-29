import { expect, test } from '@playwright/test'
import { fakeDemo } from './fakeDemo'
import { isolateMovement } from './helpers'

test('生产构建里没有解析实验页', async ({ page }) => {
  await page.goto('/#/lab')
  await expect(page.getByRole('heading', { name: '解析实验' })).toHaveCount(0)
})

test('校准：零位移拒绝，两次不一致重来，一致后保存', async ({ page }) => {
  await isolateMovement(page)
  // 锁定被拒的原因只在控制台里，失败时要能从日志看到
  page.on('console', (m) => m.type() === 'warning' && console.log(m.text()))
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

test('浏览器因锁定太频繁而拒绝时自动重试', async ({ page }) => {
  await page.addInitScript(() => {
    const real = Element.prototype.requestPointerLock
    let until = 0
    // 与实测一致：约两秒的窗口内一律拒绝
    Element.prototype.requestPointerLock = function (options) {
      until ||= performance.now() + 2000
      if (performance.now() >= until) return real.call(this, options)
      return Promise.reject(new DOMException('Too many pointer lock requests in a short window of time.', 'NotAllowedError'))
    }
  })
  await page.goto('/#/settings')
  const pad = page.getByTestId('pad')
  await pad.getByRole('button', { name: '开始第一次' }).click()
  await expect(pad.getByRole('button', { name: '正在锁定鼠标' })).toBeDisabled()
  await expect(pad).toHaveAttribute('data-active', 'true')
})

test('直接打开练习页时引导回示例局', async ({ page }) => {
  await page.goto('/#/drill')
  await expect(page.getByRole('heading', { name: '还没有选好角度' })).toBeVisible()
})

for (const route of ['', 'warmup', 'replay', 'settings', 'import', 'history', 'challenge'])
  test(`手机宽度不横向溢出：/${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/#/${route}`)
    await expect(page.locator('h1')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })

test('部署在子路径下，资源、Worker 与刷新都正常', async ({ page }) => {
  const missing: string[] = []
  page.on('response', (r) => r.status() >= 400 && missing.push(r.url()))
  await page.goto('http://127.0.0.1:4174/some/path/#/import')
  await page.reload()
  await page.getByLabel('选择文件').setInputFiles({ name: 'a.dem', mimeType: '', buffer: fakeDemo() })
  await expect(page.getByRole('alert')).toContainText('没有读到死亡事件')
  await page.getByRole('link', { name: '热身' }).click()
  await expect(page.getByRole('button', { name: '锁定鼠标并开始' })).toBeVisible()
  const notice = await page.request.get('http://127.0.0.1:4174/some/path/THIRD_PARTY_NOTICES.txt')
  expect(await notice.text()).toContain('three.js authors')
  expect(missing).toEqual([])
})
