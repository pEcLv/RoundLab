import { DEFAULT_LEAD_MS } from '../domain/sample'
import type { ReplayMatch } from '../example/exampleMatch'

/** 回放位置。只留在内存里，用于练完后回到原处。 */
export type ReplayState = {
  player: string | null
  round: number | null
  eventId: string
  /** 相对死亡时刻，毫秒。 */
  relMs: number
  speed: number
}

export const initialReplayState = (match: ReplayMatch): ReplayState => ({
  player: null,
  round: null,
  eventId: match.events[0]!.id,
  relMs: -DEFAULT_LEAD_MS,
  speed: 1,
})
