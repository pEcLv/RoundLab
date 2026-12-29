/// <reference lib="webworker" />
import init, { parseEvent, parseHeader, parseTicks } from '@laihoe/demoparser2/wasm/pkg/demoparser2.js'
import wasmUrl from '@laihoe/demoparser2/wasm/pkg/demoparser2_bg.wasm?url'
import { checkHeader } from './header'
import type { ProbeMessage, ProbeReport, Stage } from './protocol'

const PROPS = ['X', 'Y', 'Z', 'yaw', 'pitch', 'is_alive', 'duck_amount', 'ducked', 'game_time', 'total_rounds_played']
const HEADER_FIELDS = ['map_name', 'demo_version_name', 'demo_version_guid', 'demo_file_stamp', 'network_protocol', 'patch_version']
const IDENTITY = /name|steamid/i

const post = (m: ProbeMessage) => self.postMessage(m)
// wasm-bindgen 可能返回 Map，也可能返回普通对象。
const plain = (v: unknown): Record<string, unknown> =>
  v instanceof Map ? Object.fromEntries(v) : ((v ?? {}) as Record<string, unknown>)
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(plain) : [])

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  let stage: Stage = 'loading'
  const timingsMs: ProbeReport['timingsMs'] = {}
  const run = async <T>(name: Stage, fn: () => T | Promise<T>): Promise<T> => {
    stage = name
    post({ type: 'stage', stage })
    const t = performance.now()
    const value = await fn()
    timingsMs[name] = Math.round(performance.now() - t)
    return value
  }
  try {
    const head = checkHeader(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
    if (!head.ok) throw new Error(head.message)
    const wasm = await run('loading', () => init(wasmUrl))
    const bytes = await run('reading', async () => new Uint8Array(await file.arrayBuffer()))
    const header = plain(await run('header', () => parseHeader(bytes)))
    const deaths = rows(await run('deaths', () => parseEvent(bytes, 'player_death', PROPS, ['total_rounds_played'])))
    const ticks = deaths.slice(0, 3).flatMap((d) => [Number(d.tick) - 64, Number(d.tick)])
    const samples = ticks.length
      ? rows(await run('ticks', () => parseTicks(bytes, PROPS, new Int32Array(ticks), false)))
      : []
    const id = samples[0]?.steamid
    post({
      type: 'done',
      report: {
        fileMB: file.size / 2 ** 20,
        wasmMB: wasm.memory.buffer.byteLength / 2 ** 20,
        timingsMs,
        header: Object.fromEntries(HEADER_FIELDS.filter((k) => k in header).map((k) => [k, header[k]])),
        deathCount: deaths.length,
        fields: Object.fromEntries(
          PROPS.map((p) => [p, `${samples.filter((s) => s[p] !== undefined && s[p] !== null).length} / ${samples.length}`]),
        ),
        steamidType: id === undefined ? '无样本' : typeof id,
        samples: samples.slice(0, 20).map((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !IDENTITY.test(k)))),
      },
    })
  } catch (e) {
    post({ type: 'error', stage, message: e instanceof Error ? e.message : String(e) })
  }
}
