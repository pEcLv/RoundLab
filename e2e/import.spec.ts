import { expect, test, type Page } from '@playwright/test'
import { thinClip } from '../src/domain/replayFile'
import { createExampleMatch } from '../src/example/exampleMatch'
import { fakeDemo } from './fakeDemo'
import { lockAndStart, watch } from './helpers'

const demo = (buffer: Buffer, name = 'match.dem') => ({ name, mimeType: 'application/octet-stream', buffer })
const replay = (value: unknown) => ({ name: 'mine.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) })
const good = () => ({ kind: 'roundlab-replay', version: 1, clips: createExampleMatch().events.slice(0, 3).map((e) => thinClip(e.clip)) })
const choose = (page: Page) => page.getByLabel('选择文件')
const alert = (page: Page) => page.getByRole('alert')

test('导入回放文件，选人、选死亡、练习并返回，期间没有站外请求', async ({ page }) => {
  const verify = watch(page)
  await page.goto('/')
  await page.getByRole('link', { name: '复盘本地录像' }).click()
  await expect(page.getByText('没有用真实录像核对过')).toBeVisible()
  await choose(page).setInputFiles(replay(good()))

  await expect(page.getByText('先在右侧选自己的名字')).toBeVisible()
  await page.getByRole('combobox', { name: '玩家' }).selectOption({ label: '玩家 1' })
  await expect(page.locator('.events li')).toHaveCount(2)
  await page.getByRole('button', { name: /第 2 回合/ }).click()
  await expect(page.getByTestId('drill-card')).toContainText('向右 12')
  await page.getByRole('button', { name: '前进 50 毫秒' }).click()
  const time = await page.getByTestId('time').textContent()
  await page.getByRole('button', { name: '练这个角度' }).click()
  await lockAndStart(page)
  await page.evaluate(() => document.exitPointerLock())
  await page.getByRole('button', { name: '结束这一组' }).click()
  await expect(page.getByTestId('time')).toHaveText(time!)

  // 原始内容与轨迹都不落盘
  const saved = await page.evaluate(async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, await caches.keys()]))
  expect(saved).not.toMatch(/frames|原创示例场/)
  await page.getByRole('button', { name: '回到示例局' }).click()
  await expect(page.getByText('程序合成的示例，不是真实比赛')).toBeVisible()
  verify()
})

test('无效文件说明原因，可立即重选', async ({ page }) => {
  const verify = watch(page)
  await page.goto('/#/import')
  const cases: [ReturnType<typeof demo>, string][] = [
    [demo(Buffer.alloc(0)), '文件是空的'],
    [demo(Buffer.from('BZh91AY')), 'bz2 压缩包'],
    [demo(Buffer.from('hello world, not a demo')), '不是 CS2 录像'],
    [demo(Buffer.concat([Buffer.from('PBDEMS2\0'), Buffer.alloc(5000, 0xff)])), '解析器'],
    [demo(fakeDemo()), '没有读到死亡事件'],
    [replay({ ...good(), extra: 1 }), '不是有效的 RoundLab 回放文件'],
  ]
  for (const [file, text] of cases) {
    await choose(page).setInputFiles(file)
    await expect(alert(page)).toContainText(text)
  }
  await choose(page).setInputFiles(replay(good()))
  await expect(page.locator('main')).toHaveAttribute('data-route', 'replay')
  verify()
})

test('取消后终止旧任务，迟到的结果不影响新文件', async ({ page, context }) => {
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await context.route('**/*.wasm', async (route) => {
    await held
    await route.continue().catch(() => {})
  })
  await page.goto('/#/import')
  await choose(page).setInputFiles(demo(fakeDemo()))
  await expect(page.getByRole('status')).toContainText('正在载入解析器')
  await page.getByRole('button', { name: '取消' }).click()
  await expect(page.getByRole('status')).toContainText('已取消')
  await choose(page).setInputFiles(replay(good()))
  await expect(page.locator('main')).toHaveAttribute('data-route', 'replay')
  release()
  await page.waitForTimeout(500)
  await expect(page.locator('main')).toHaveAttribute('data-route', 'replay')
  await expect(page.locator('.events li')).toHaveCount(3)
})

test('内容安全策略拦截站外请求与内联脚本', async ({ page }) => {
  await page.goto('/')
  const blocked = await page.evaluate(async () => {
    const out: string[] = []
    document.addEventListener('securitypolicyviolation', (e) => out.push(e.effectiveDirective))
    await fetch('https://example.com/').catch(() => {})
    const s = document.createElement('script')
    s.textContent = 'window.injected = true'
    document.body.append(s)
    await new Promise((r) => setTimeout(r, 100))
    return [...out, String('injected' in window)]
  })
  expect(blocked).toEqual(['connect-src', 'script-src-elem', 'false'])
})
