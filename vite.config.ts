import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // 相对路径加 hash 路由，部署到任意子路径都能刷新。
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
})
