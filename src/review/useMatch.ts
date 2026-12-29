import { useCallback, useEffect, useRef, useState } from 'react'
import { createExampleMatch } from '../example/exampleMatch'
import { checkFile, ImportClient } from '../parser/client'
import { explain, type OpenStage } from '../parser/demo'
import type { ReplayMatch } from './match'
import { initialReplayState, type ReplayState } from './state'

export type ImportStatus =
  | { at: 'idle' }
  | { at: 'running'; stage: OpenStage | 'checking' }
  | { at: 'cancelled' }
  | { at: 'error'; message: string; detail: string }
export type ClipStatus = 'loading' | { message: string; detail: string }

/** 当前比赛、回放位置与导入任务。换文件即终止旧任务，旧轨迹也一并丢弃。 */
export const useMatch = (onOpened: () => void) => {
  const [match, setMatch] = useState<ReplayMatch>(createExampleMatch)
  const [replay, setReplay] = useState<ReplayState>(() => initialReplayState(match))
  const [status, setStatus] = useState<ImportStatus>({ at: 'idle' })
  const [clips, setClips] = useState<Record<string, ClipStatus>>({})
  const client = useRef<ImportClient | null>(null)
  /** 每次换文件或取消都递增，过期的异步结果据此丢弃。 */
  const job = useRef(0)
  const pending = useRef(new Set<string>())

  const show = useCallback((m: ReplayMatch) => {
    setMatch(m)
    setReplay(initialReplayState(m))
    setClips({})
    pending.current.clear()
  }, [])
  const stop = useCallback(() => {
    job.current++
    client.current?.dispose()
    client.current = null
  }, [])
  useEffect(() => stop, [stop])

  const showExample = useCallback(() => {
    stop()
    setStatus({ at: 'idle' })
    show(createExampleMatch())
  }, [stop, show])

  const open = useCallback(
    async (file: File) => {
      showExample()
      const id = job.current
      setStatus({ at: 'running', stage: 'checking' })
      try {
        const kind = await checkFile(file)
        if (id !== job.current) return
        const c = new ImportClient((stage) => id === job.current && setStatus({ at: 'running', stage }))
        client.current = c
        const m = await c.open(file, kind)
        if (id !== job.current) return
        setStatus({ at: 'idle' })
        show(m)
        onOpened()
      } catch (e) {
        if (id !== job.current) return
        stop()
        const p = explain(e)
        setStatus({ at: 'error', message: p.message, detail: p.detail })
      }
    },
    [showExample, show, stop, onOpened],
  )

  const cancel = useCallback(() => {
    stop()
    setStatus({ at: 'cancelled' })
  }, [stop])

  const loadClip = useCallback(async (eventId: string) => {
    const c = client.current
    if (!c || pending.current.has(eventId)) return
    pending.current.add(eventId)
    const id = job.current
    setClips((s) => ({ ...s, [eventId]: 'loading' }))
    try {
      const clip = await c.clip(eventId)
      if (id !== job.current) return
      setMatch((m) => ({ ...m, events: m.events.map((e) => (e.id === eventId ? { ...e, clip } : e)) }))
    } catch (e) {
      if (id !== job.current) return
      const p = explain(e)
      setClips((s) => ({ ...s, [eventId]: { message: p.message, detail: p.detail } }))
    } finally {
      if (id === job.current) pending.current.delete(eventId)
    }
  }, [])

  return { match, replay, setReplay, status, clips, open, cancel, loadClip, showExample }
}
