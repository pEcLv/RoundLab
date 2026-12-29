/// <reference lib="webworker" />
import init, { parseEvents, parseHeader, parseTicks } from '@laihoe/demoparser2/wasm/pkg/demoparser2.js'
import wasmUrl from '@laihoe/demoparser2/wasm/pkg/demoparser2_bg.wasm?url'
import { parseReplayFile } from '../domain/replayFile'
import type { ReplayClip } from '../domain/schema'
import type { ReplayMatch } from '../review/match'
import { DemoProblem, explain, openDemo, readClip, type DemoApi, type OpenStage } from './demo'

/** 只报告阶段，不编造百分比。 */
export type ImportRequest = { type: 'open'; file: File; kind: 'demo' | 'file' } | { type: 'clip'; id: string }
export type ImportReply =
  | { type: 'stage'; stage: OpenStage }
  | { type: 'opened'; match: ReplayMatch }
  | { type: 'clip'; id: string; clip: ReplayClip }
  | { type: 'error'; id: string | null; message: string; detail: string }

const post = (m: ImportReply) => self.postMessage(m)
let load: (id: string) => ReplayClip = () => {
  throw new DemoProblem('还没有打开录像。')
}

const openDemoFile = async (file: File): Promise<ReplayMatch> => {
  post({ type: 'stage', stage: 'loading' })
  await init(wasmUrl)
  post({ type: 'stage', stage: 'reading' })
  const bytes = new Uint8Array(await file.arrayBuffer())
  const api: DemoApi = {
    header: () => parseHeader(bytes),
    events: (names, player, other) => parseEvents(bytes, names, player, other),
    ticks: (props, ticks) => parseTicks(bytes, props, new Int32Array(ticks), false),
  }
  const index = openDemo(api, (stage) => post({ type: 'stage', stage }))
  load = (id) => readClip(api, index, id)
  return {
    source: 'demo',
    title: index.map,
    players: index.players,
    events: index.deaths.map((d) => ({ id: d.id, round: d.round.number, victim: d.victim, killer: d.killer, clip: null })),
  }
}

const openReplayFile = async (file: File): Promise<ReplayMatch> => {
  post({ type: 'stage', stage: 'reading' })
  const data = parseReplayFile(await file.text())
  if (!data) throw new DemoProblem('这不是有效的 RoundLab 回放文件，或文件内容已被改动。')
  const clips = new Map(data.clips.map((c, i) => [`c${i + 1}`, c]))
  load = (id) => clips.get(id)!
  const ids = new Set(data.clips.flatMap((c) => [c.event.victim, ...(c.event.killer ? [c.event.killer] : []), ...c.frames[0]!.players.map((p) => p.id)]))
  return {
    source: 'file',
    title: data.clips[0]!.map,
    players: [...ids].map((id) => ({ id, name: /^p\d+$/.test(id) ? `玩家 ${id.slice(1)}` : id })),
    events: [...clips].map(([id, c]) => ({ id, round: c.round, victim: c.event.victim, killer: c.event.killer, clip: null })),
  }
}

self.onmessage = async ({ data }: MessageEvent<ImportRequest>) => {
  try {
    if (data.type === 'open')
      post({ type: 'opened', match: await (data.kind === 'demo' ? openDemoFile(data.file) : openReplayFile(data.file)) })
    else post({ type: 'clip', id: data.id, clip: load(data.id) })
  } catch (e) {
    const p = explain(e)
    post({ type: 'error', id: data.type === 'clip' ? data.id : null, message: p.message, detail: p.detail })
  }
}
