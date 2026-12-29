import { expect, test } from '@playwright/test'
import { fakeDemo } from './fakeDemo'
import { fire, lockAndStart } from './helpers'

const file = (buffer: Buffer) => ({ name: 'sample.dem', mimeType: 'application/octet-stream', buffer })

test('解析实验：文件头、压缩包、损坏文件与取消', async ({ page }) => {
  await page.goto('/#/lab')
  const input = page.getByLabel('选择录像')
  const status = page.getByRole('status')

  await input.setInputFiles(file(fakeDemo()))
  await expect(status).toContainText('完成，找到 0 次死亡')
  await expect(page.locator('pre')).toContainText('synthetic_header_only')

  await input.setInputFiles(file(Buffer.from('BZh91AY&SY............')))
  await expect(status).toContainText('bz2 压缩包')

  await input.setInputFiles(file(Buffer.concat([Buffer.from('PBDEMS2\0'), Buffer.alloc(5000, 0xff)])))
  await expect(status).toContainText('停在')

  // 扣住解析器的下载，让任务停在可取消的阶段，不靠大文件拖时间
  await page.context().route('**/*.wasm*', () => {})
  await input.setInputFiles(file(fakeDemo()))
  await page.getByRole('button', { name: '取消' }).click()
  await expect(status).toContainText('已取消')
  await page.context().unroute('**/*.wasm*')
  await input.setInputFiles(file(fakeDemo()))
  await expect(status).toContainText('完成')
})

test('开发模式（StrictMode 双重挂载）下训练能正常开始', async ({ page }) => {
  await page.goto('/#/warmup')
  await lockAndStart(page)
  await fire(page)
  await expect(page.locator('.hud')).toContainText('准确率 0%')
})
