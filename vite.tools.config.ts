import { defineConfig } from 'vite'

// 本地转换工具：与网页共用 src/parser/demo.ts，打包成单个 Node 脚本。
export default defineConfig({
  build: {
    ssr: 'tools/convert.ts',
    outDir: 'dist-tools',
    rolldownOptions: { output: { entryFileNames: 'convert.mjs' } },
  },
})
