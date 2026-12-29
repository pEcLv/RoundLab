import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/**
 * 只允许本站资源。WASM 编译需要 wasm-unsafe-eval，这个权限不包含普通的 eval。
 * 写进 HTML，任何静态托管都生效。开发服务器依赖内联脚本与 WebSocket，所以只在构建时加入。
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const csp = (): Plugin => ({
  name: 'roundlab-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
  ],
})

/** 许可证随产物一起分发，页脚链接到它们。 */
const licenses = (): Plugin => ({
  name: 'roundlab-licenses',
  apply: 'build',
  generateBundle() {
    for (const [file, fileName] of [['LICENSE', 'LICENSE.txt'], ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.txt']])
      this.emitFile({ type: 'asset', fileName: fileName!, source: readFileSync(file!, 'utf8') })
  },
})

export default defineConfig({
  // 相对路径加 hash 路由，部署到任意子路径都能刷新。
  base: './',
  plugins: [react(), csp(), licenses()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
})
