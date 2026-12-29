import { expect, test, type Page } from '@playwright/test'
import { thinClip } from '../src/domain/replayFile'
import { createExampleMatch } from '../src/example/exampleMatch'
import { lockAndStart } from './helpers'

/** 独立审查发现的问题，各留一条回归测试。 */
const replay = () => ({
  name: 'mine.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ kind: 'roundlab-replay', version: 1, clips: createExampleMatch().events.slice(0, 3).map((e) => thinClip(e.clip)) })),
})
const challenge = (rightDeg: number) => JSON.stringify({ version: 1, mode: 'angle', rightDeg, upDeg: 0, radiusDeg: 2, seed: 9, trials: 10, timeoutMs: 2000 })
const result = (rightDeg: number) => ({
  key: `angle|${rightDeg}`,
  at: 1_760_000_000_000,
  conditions: { degPerCount: 0.04, hFovDeg: 130, input: 'raw' },
  summary: { mode: 'angle', trials: 10, hits: 5, misses: 5, timeouts: 0, hitRate: 0.5, medianHitMs: 300, biasRight: 0, biasUp: 0 },
  drill: JSON.parse(challenge(rightDeg)),
})

/** 直接写入一条成绩，省去练完十次。 */
const seedResult = async (page: Page, rightDeg: number) => {
  await page.goto('/#/history')
  await expect(page.getByText('还没有成绩')).toBeVisible()
  await page.evaluate(
    (r) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('roundlab', 1)
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('results', 'readwrite')
          tx.objectStore('results').add(r)
          tx.oncomplete = () => (open.result.close(), resolve())
        }
      }),
    result(rightDeg),
  )
  await page.reload()
  await expect(page.getByRole('button', { name: '再练这个角度' })).toBeVisible()
}

test('再点一次已选中的死亡，画面、时间轴和文字一起回到前 1 秒', async ({ page }) => {
  await page.goto('/#/replay')
  const slider = page.getByRole('slider', { name: '回放时间' })
  await page.getByRole('button', { name: '死亡时刻' }).click()
  await expect(slider).toHaveValue('0')
  await page.locator('.events button[aria-pressed=true]').click()
  await expect(page.getByTestId('time')).toContainText('死亡前 1.00 秒')
  await expect(slider).toHaveValue('-1000')
})

test('训练中录像读完，不打断训练，之后可以打开', async ({ page }) => {
  await page.goto('/#/import')
  // 扣住 Worker 的脚本，等训练开始后再放行
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.context().route('**/*import.worker*', async (route) => {
    await held
    await route.continue()
  })
  await page.getByLabel('选择文件').setInputFiles(replay())
  await page.getByRole('link', { name: '热身', exact: true }).click()
  await lockAndStart(page)
  release()
  await page.waitForTimeout(1000)
  await expect(page.locator('main')).toHaveAttribute('data-route', 'warmup')
  await expect(page.locator('.stage')).toHaveAttribute('data-phase', 'live')
  await page.evaluate(() => document.exitPointerLock())
  await page.getByRole('button', { name: '结束这一组' }).click()
  await page.getByRole('button', { name: '打开录像' }).click()
  await expect(page.locator('main')).toHaveAttribute('data-route', 'replay')
  await expect(page.locator('.events li')).toHaveCount(3)
})

test('读取成绩失败一次后能恢复，并说明情况', async ({ page }) => {
  await seedResult(page, 20)
  await page.addInitScript(() => {
    const real = IDBFactory.prototype.open
    let failed = false
    IDBFactory.prototype.open = function (...args) {
      if (failed) return real.apply(this, args)
      failed = true
      throw new DOMException('transient', 'UnknownError')
    }
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('读不到')
  await page.getByRole('link', { name: '热身', exact: true }).click()
  await page.getByRole('link', { name: '成绩', exact: true }).click()
  await expect(page.getByRole('button', { name: '再练这个角度' })).toBeVisible()
})

test('清空失败时如实提示，不假装已清空', async ({ page }) => {
  await seedResult(page, 20)
  await page.evaluate(() => {
    IDBObjectStore.prototype.clear = () => {
      throw new DOMException('disk', 'UnknownError')
    }
  })
  await page.getByRole('button', { name: '清空所有成绩' }).click()
  await page.getByRole('button', { name: '确认清空' }).click()
  await expect(page.getByRole('alert')).toContainText('没能清空')
  await expect(page.getByRole('button', { name: '再练这个角度' })).toBeVisible()
})

test('调小 FOV 后，历史里看不见的角度不能开练', async ({ page }) => {
  await seedResult(page, 60)
  await page.getByRole('button', { name: '再练这个角度' }).click()
  await expect(page.getByRole('heading', { name: '目标在画面之外' })).toBeVisible()
  await expect(page.getByRole('button', { name: '锁定鼠标并开始' })).toHaveCount(0)
})

test('改动挑战内容后，旧的检查结果作废', async ({ page }) => {
  await page.goto('/#/challenge')
  await page.getByLabel('或粘贴内容').fill(challenge(20))
  await page.getByRole('button', { name: '检查内容' }).click()
  await expect(page.getByRole('button', { name: '开始挑战' })).toBeVisible()
  await page.getByLabel('或粘贴内容').fill(challenge(-15))
  await expect(page.getByRole('button', { name: '开始挑战' })).toHaveCount(0)
})
