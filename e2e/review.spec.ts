import { expect, test, type Page } from '@playwright/test'
import { fire, GAIN, lockAndStart, stage, watch } from './helpers'

const card = (page: Page) => page.getByTestId('drill-card')
const time = (page: Page) => page.getByTestId('time')
const practice = (page: Page) => page.getByRole('button', { name: '练这个角度' })

/**
 * 打完十次。null 表示等到超时，数值为水平方向故意偏出的度数。
 * 瞄准与开枪在页面内逐帧等待亮靶后执行，避免测试进程往返太慢撞上 2 秒超时。
 */
const tenShots = async (page: Page, right: number, up: number, plan: (number | null)[]) => {
  for (const [i, off] of plan.entries()) {
    await page.waitForFunction(
      ([label, dx, dy]) => {
        const live = document.querySelector('.stage')?.getAttribute('data-phase') === 'live'
        if (!live || !document.querySelector('.hud')?.textContent?.includes(label)) return false
        if (dx === null) return true
        document.dispatchEvent(new MouseEvent('mousemove', { movementX: dx, movementY: dy }))
        document.dispatchEvent(new MouseEvent('mousedown', { button: 0 }))
        document.dispatchEvent(new MouseEvent('mouseup', { button: 0 }))
        return true
      },
      [`第 ${i + 1} / 10 次`, off === null ? null : (right + off) / GAIN, -up / GAIN] as const,
      { polling: 'raf', timeout: 8000 },
    )
  }
}

test('示例局：选死亡、拖动回放、十次转枪、看结果、回到原时间', async ({ page }) => {
  test.setTimeout(90_000)
  const verify = watch(page)
  await page.goto('/')
  await page.getByRole('link', { name: '体验示例局' }).click()
  await expect(page.getByText('程序合成的示例，不是真实比赛')).toBeVisible()
  await expect(card(page)).toContainText('向右 12.0°')
  await expect(card(page)).toContainText('向上 2.0°')

  // 选另一次死亡，再真实拖动时间轴
  await page.getByRole('button', { name: /第 3 回合/ }).click()
  await expect(time(page)).toContainText('死亡前 1.00 秒')
  const slider = page.getByRole('slider', { name: '回放时间' })
  const box = (await slider.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.57, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect(time(page)).not.toContainText('死亡前 1.00 秒')
  await page.getByRole('button', { name: '2×' }).click()

  const chosen = await time(page).textContent()
  const angle = (await card(page).locator('.angle').textContent())!
  const [, side, right, vertical, up] = /向(左|右) ([\d.]+)°向(上|下) ([\d.]+)°/.exec(angle)!
  const r = Number(right) * (side === '右' ? 1 : -1)
  const u = Number(up) * (vertical === '上' ? 1 : -1)

  await practice(page).click()
  await lockAndStart(page)
  await tenShots(page, r, u, [0, 0, 0, 0, 0, 0, 4, 4, -4, null])

  const result = page.getByTestId('drill-result')
  await expect(result).toBeVisible()
  await expect(page.locator('.stats dd').first()).toHaveText('60%')
  await expect(page.locator('.facts dd').first()).toHaveText('3')
  await expect(page.locator('.facts dd').nth(1)).toHaveText('1')
  await expect(result).toContainText('6 个命中样本')
  await expect(page.locator('.trials li')).toHaveText([/命中/, /命中/, /命中/, /命中/, /命中/, /命中/, /脱靶/, /脱靶/, /脱靶/, /超时/])

  // 再练十次并与上一组对比
  await page.getByRole('button', { name: '再练十次' }).click()
  await lockAndStart(page)
  await tenShots(page, r, u, [0, 0, 0, 0, 0, 0, 0, 0, 4, 4])
  await expect(page.locator('.stats dd').first()).toHaveText('80%')
  await expect(result).toContainText('+20 个百分点')

  await page.getByRole('link', { name: /^回到第 3 回合/ }).click()
  await expect(time(page)).toHaveText(chosen!)
  await expect(card(page).locator('.angle')).toHaveText(angle)
  await expect(page.getByRole('button', { name: /第 3 回合/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true')

  // 成绩里不留下回合、玩家或时间点
  const stored = await page.evaluate(() => localStorage.getItem('roundlab.results.v1'))
  expect(Object.keys(JSON.parse(stored!)[0]).sort()).toEqual(['at', 'key', 'summary'])
  expect(stored).not.toMatch(/p[1-4]|白桦|回合/)
  verify()
})

test('不可生成的片段说明原因，换时间后可用', async ({ page }) => {
  await page.goto('/#/replay')
  await page.getByRole('button', { name: /第 6 回合/ }).click()
  await expect(card(page)).toContainText('没有击杀者')
  await expect(practice(page)).toBeDisabled()

  await page.getByRole('button', { name: /第 5 回合/ }).click()
  await expect(card(page)).toContainText('缺少超过 100 毫秒')
  await expect(practice(page)).toBeDisabled()
  for (let i = 0; i < 9; i++) await page.getByRole('button', { name: '前进 50 毫秒' }).click()
  await expect(practice(page)).toBeEnabled()

  await page.getByRole('button', { name: /第 8 回合/ }).click()
  await expect(card(page)).toContainText('画面之外')
  await page.getByRole('button', { name: '死亡时刻' }).click()
  await expect(card(page)).toContainText('已经死亡')
})

test('播放、暂停、倍速与筛选', async ({ page }) => {
  await page.goto('/#/replay')
  await page.getByRole('button', { name: '播放', exact: true }).click()
  await expect(time(page)).toContainText('死亡后', { timeout: 4000 })
  await page.getByRole('button', { name: '暂停' }).click()
  const stopped = await time(page).textContent()
  await page.waitForTimeout(300)
  await expect(time(page)).toHaveText(stopped!)

  await page.getByRole('combobox', { name: '玩家' }).selectOption({ label: '白桦' })
  await expect(page.locator('.events li')).toHaveCount(2)
  await expect(page.getByRole('button', { name: /第 3 回合/ })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('combobox', { name: '回合' }).selectOption('8')
  await expect(page.locator('.events li')).toHaveCount(1)
  await page.getByRole('combobox', { name: '玩家' }).selectOption({ label: '青石' })
  await expect(page.locator('.events')).toContainText('没有死亡记录')
})

test('提前点击不计分，暂停后重开当前次', async ({ page }) => {
  await page.goto('/#/replay')
  await practice(page).click()
  await lockAndStart(page)
  await fire(page)
  await expect(page.locator('.hud')).toContainText('点早了')
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  await page.evaluate(() => document.exitPointerLock())
  await expect(stage(page)).toHaveAttribute('data-phase', 'paused')
  await lockAndStart(page, '继续')
  await expect(page.locator('.hud')).toContainText('第 1 / 10 次')
  await expect(page.locator('.hud')).toContainText('命中 0')
})
