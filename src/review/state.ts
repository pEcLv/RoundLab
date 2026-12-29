import { DEFAULT_LEAD_MS } from '../domain/sample'
import type { ReplayMatch } from './match'

/** 回放位置。只留在内存里，用于练完后回到原处。 */
export type ReplayState = {
  player: string | null
  round: number | null
  /** 真实录像先让用户选人，不替他挑死亡事件。 */
  eventId: string | null
  /** 相对死亡时刻，毫秒。 */
  relMs: number
  speed: number
}

export const initialReplayState = (match: ReplayMatch): ReplayState => ({
  player: null,
  round: null,
  eventId: match.source === 'example' ? match.events[0]!.id : null,
  relMs: -DEFAULT_LEAD_MS,
  speed: 1,
})
