import { devices, expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { parseReplayFile, thinClip } from '../src/domain/replayFile'
import { createExampleMatch } from '../src/example/exampleMatch'
import { lockAndStart, tenShots, watch } from './helpers'

const json = (value: unknown, name = 'c.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) })
const challenge = { version: 1, mode: 'angle', rightDeg: 20, upDeg: 0, radiusDeg: 2, seed: 9, trials: 10, timeoutMs: 2000 }

test('挑战文件：拒绝异常内容，完成后导出相同的练习', async ({ page }) => {
  test.setTimeout(90_000)
  const verify = watch(page)
  await page.goto('/')
  await page.getByRole('link', { name: '打开挑战' }).click()
  const pick = page.getByLabel('选择挑战文件')
  await pick.setInputFiles(json({ ...challenge, script: '<img src=x onerror=alert(1)>' }))
  await expect(page.getByRole('alert')).toContainText('不该有的字段')
  await pick.setInputFiles({ name: 'big.json', mimeType: '', buffer: Buffer.alloc(20_000, 32) })
  await expect(page.getByRole('alert')).toContainText('16 KB')
  await page.getByLabel('或粘贴内容').fill(JSON.stringify(challenge))
  await page.getByRole('button', { name: '检查内容' }).click()
  await expect(page.getByRole('status')).toContainText('向右 20.0°（仅水平）')
  await page.getByRole('button', { name: '开始挑战' }).click()
  await lockAndStart(page)
  await tenShots(page, 20, 0, Array(10).fill(0))
  const result = page.getByTestId('drill-result')
  await expect(result).toBeVisible({ timeout: 8000 })
  await expect(page.locator('.stats dd').first()).toHaveText('100%')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出挑战文件' }).click()])
  expect(JSON.parse(readFileSync(await download.path(), 'utf8'))).toEqual(challenge)
  verify()
})

test('导出单段回放前先说明内容，导出的文件不含名字', async ({ page }) => {
  await page.goto('/#/import')
  const clips = createExampleMatch().events.slice(0, 2).map((e) => e.clip)
  await page.getByLabel('选择文件').setInputFiles(json({ kind: 'roundlab-replay', version: 1, clips }))
  await page.getByRole('button', { name: /第 3 回合/ }).click()
  await page.getByRole('button', { name: '导出这一段' }).click()
  await expect(page.getByText('含地图、回合与坐标，不含名字。')).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '确认导出' }).click()])
  const file = parseReplayFile(readFileSync(await download.path(), 'utf8'))
  expect(file?.clips.map((c) => c.round)).toEqual([3])
})

test.describe('手机', () => {
  const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
  test.use(phone)
  test('可查看精简回放，不提供练习按钮', async ({ page }) => {
    await page.goto('/#/import')
    const clips = [thinClip(createExampleMatch().events[0]!.clip)]
    await page.getByLabel('选择文件').setInputFiles(json({ kind: 'roundlab-replay', version: 1, clips }))
    await page.getByRole('button', { name: /第 2 回合/ }).tap()
    await expect(page.getByTestId('drill-card')).toContainText('向右 12')
    await expect(page.getByRole('button', { name: '练这个角度' })).toBeHidden()
    await expect(page.getByText('练习需要电脑和鼠标')).toBeVisible()
    await page.getByRole('button', { name: '播放', exact: true }).tap()
    await expect(page.getByTestId('time')).toContainText('死亡后', { timeout: 5000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
