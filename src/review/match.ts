import type { ReplayClip } from '../domain/schema'

export type ReplayEvent = {
  id: string
  round: number
  victim: string
  killer: string | null
  note?: string
  /** 真实录像的轨迹按需读取，读到之前为 null。 */
  clip: ReplayClip | null
}

export type ReplayMatch = {
  source: 'example' | 'demo' | 'file'
  title: string
  /** 名字只留在内存里，用来让用户认出自己。 */
  players: { id: string; name: string }[]
  events: ReplayEvent[]
}
