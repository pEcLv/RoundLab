import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  // 有界面模式下多个窗口会互相抢焦点，加 --workers=1。
  fullyParallel: true,
  workers: 3,
  use: { viewport: { width: 1440, height: 900 }, browserName: 'chromium', actionTimeout: 8_000 },
  projects: [
    // 产品流程跑生产构建，解析实验只存在于开发服务器。
    { name: 'app', testIgnore: /lab\.spec/, use: { baseURL: 'http://127.0.0.1:4173' } },
    { name: 'lab', testMatch: /lab\.spec/, use: { baseURL: 'http://127.0.0.1:5174' } },
  ],
  webServer: [
    { command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173' },
    // 同一项目故意开第二个预览，模拟子路径部署。
    // 同一份构建再开一个预览，模拟子路径部署。Vite 默认不许重复启动，这里是有意的。
    {
      command: 'pnpm exec vite preview --host 127.0.0.1 --port 4174 --strictPort --bypass-lock --base /some/path/',
      url: 'http://127.0.0.1:4174/some/path/',
    },
    { command: 'pnpm exec vite --host 127.0.0.1 --port 5174 --strictPort', url: 'http://127.0.0.1:5174' },
  ],
})
