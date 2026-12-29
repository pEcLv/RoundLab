import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { parseEvents, parseHeader, parseTicks } from '@laihoe/demoparser2'
import { MAX_REPLAY_FILE_BYTES, thinClip, type ReplayFile } from '../src/domain/replayFile'
import { DemoProblem, explain, openDemo, readClip, type DemoApi } from '../src/parser/demo'
import { checkHeader } from '../src/parser/header'

const USAGE = `把 CS2 录像转成 RoundLab 回放文件，全程在本机完成。

  pnpm convert match.dem                        列出玩家
  pnpm convert match.dem --player 3             导出第 3 名玩家的全部死亡
  pnpm convert match.dem --player 3 --out a.json

输出不含玩家名与账号 ID，但含地图名、回合和坐标。已有同名文件时不会覆盖。`

const main = () => {
  const { values, positionals } = parseArgs({
    // 旧版 pnpm 会把分隔符 -- 原样传下来
    args: process.argv.slice(2).filter((a) => a !== '--'),
    allowPositionals: true,
    options: { player: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean' } },
  })
  const file = positionals[0]
  if (values.help || !file) {
    console.log(USAGE)
    return
  }
  if (!existsSync(file) || !statSync(file).isFile()) throw new DemoProblem(`找不到文件：${file}`)
  const bytes = readFileSync(file)
  const head = checkHeader(bytes.subarray(0, 16))
  if (!head.ok) throw new DemoProblem(head.message)

  const api: DemoApi = {
    header: () => parseHeader(bytes),
    events: (names, player, other) => parseEvents(bytes, names, player, other),
    ticks: (props, ticks) => parseTicks(bytes, props, ticks),
  }
  const index = openDemo(api)
  const deathsOf = (id: string) => index.deaths.filter((d) => d.victim === id)
  const listed = index.players.filter((p) => deathsOf(p.id).length > 0)

  if (values.player === undefined) {
    console.log(`地图 ${index.map}，共 ${index.deaths.length} 次死亡。\n`)
    listed.forEach((p, i) => console.log(`${String(i + 1).padStart(3)}  ${p.name}（${deathsOf(p.id).length} 次死亡）`))
    console.log('\n加上 --player 序号 导出。')
    return
  }
  const me = listed[Number(values.player) - 1]
  if (!me) throw new DemoProblem(`没有第 ${values.player} 名玩家，先不带 --player 运行查看列表。`)
  const out = values.out ?? `roundlab-${Date.now()}.replay.json`

  const deaths = deathsOf(me.id)
  const clips = deaths.flatMap((d, i) => {
    process.stderr.write(`\r正在读取第 ${i + 1} / ${deaths.length} 次死亡`)
    try {
      return [thinClip(readClip(api, index, d.id))]
    } catch (e) {
      process.stderr.write(`\n跳过第 ${d.round.number} 回合：${explain(e).message}\n`)
      return []
    }
  })
  process.stderr.write('\n')
  if (clips.length === 0) throw new DemoProblem('没有任何一次死亡能读出轨迹。')
  const data: ReplayFile = { kind: 'roundlab-replay', version: 1, clips }
  const text = JSON.stringify(data)
  if (Buffer.byteLength(text) > MAX_REPLAY_FILE_BYTES) throw new DemoProblem('输出超过网页能读取的大小。')
  writeFileSync(out, text, { flag: 'wx' })
  console.log(`已写入 ${out}，共 ${clips.length} 段。在网页「复盘本地录像」里选择它。`)
}

try {
  main()
} catch (e) {
  if (e instanceof Error && 'code' in e && e.code === 'EEXIST') console.error('输出文件已存在，请换一个名字。')
  else {
    const p = explain(e)
    console.error(p.detail ? `${p.message}\n原始信息：${p.detail}` : p.message)
  }
  process.exitCode = 1
}
