// 检查构建产物：不含录像、源码映射、私有样本、本机路径，也不引用站外资源。
import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'

const root = 'dist'
const ALLOWED = new Set(['.html', '.js', '.css', '.wasm', '.txt'])
const problems = []
const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())

for (const e of files) {
  const path = join(e.parentPath, e.name)
  if (!ALLOWED.has(extname(e.name))) problems.push(`${path}：不该出现的文件类型`)
  const data = readFileSync(path)
  if (data.subarray(0, 7).toString('latin1') === 'PBDEMS2') problems.push(`${path}：内容是录像`)
  const text = data.toString('latin1')
  for (const p of [process.cwd(), homedir() === '/' ? null : homedir() + '/'].filter(Boolean))
    if (text.includes(p)) problems.push(`${path}：含本机路径 ${p}`)
  if (e.name.endsWith('.html') && /(?:src|href)="(?:https?:)?\/\//.test(text)) problems.push(`${path}：引用站外资源`)
  if (e.name.endsWith('.css') && /url\(\s*["']?(?:https?:)?\/\/|@import/.test(text)) problems.push(`${path}：引用站外资源`)
}
for (const must of ['index.html', 'LICENSE.txt', 'THIRD_PARTY_NOTICES.txt'])
  if (!files.some((e) => e.name === must)) problems.push(`缺少 ${must}`)

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`产物检查通过，共 ${files.length} 个文件。`)
