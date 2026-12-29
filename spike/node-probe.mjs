// 用本机录像检查 Node 版解析器的字段、耗时与内存，对应备选方案（本地转换工具）。
// 用法：pnpm spike:node -- /绝对路径/match.dem
// 输出不含玩家名与账号 ID，可以抄进 docs/spike.md。
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { parseEvent, parseHeader, parseTicks } = require('@laihoe/demoparser2')
const { version } = require('@laihoe/demoparser2/package.json')

const PROPS = ['X', 'Y', 'Z', 'yaw', 'pitch', 'is_alive', 'duck_amount', 'ducked', 'game_time', 'total_rounds_played']
const file = process.argv.slice(2).find((a) => a !== '--')
if (!file) {
  console.error('请给出 .dem 文件路径。')
  process.exit(2)
}

const timingsMs = {}
const run = (name, fn) => {
  const t = performance.now()
  try {
    return fn()
  } catch (e) {
    console.error(`停在 ${name}：${e.message}`)
    process.exit(1)
  } finally {
    timingsMs[name] = Math.round(performance.now() - t)
  }
}

const header = run('header', () => parseHeader(file))
const deaths = run('deaths', () => parseEvent(file, 'player_death', PROPS, ['total_rounds_played']))
const ticks = deaths.slice(0, 3).flatMap((d) => [d.tick - 64, d.tick])
const samples = ticks.length ? run('ticks', () => parseTicks(file, PROPS, ticks)) : []

console.log(
  JSON.stringify(
    {
      parser: version,
      fileMB: +(statSync(file).size / 2 ** 20).toFixed(1),
      timingsMs,
      peakRssMB: Math.round(process.resourceUsage().maxRSS / 1024),
      map: header.map_name,
      patch: header.patch_version,
      deathCount: deaths.length,
      steamidType: samples[0] ? typeof samples[0].steamid : '无样本',
      fields: Object.fromEntries(PROPS.map((p) => [p, `${samples.filter((s) => s[p] != null).length} / ${samples.length}`])),
      samples: samples.slice(0, 20).map(({ name, steamid, ...rest }) => rest),
    },
    null,
    2,
  ),
)
