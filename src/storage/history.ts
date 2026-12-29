import { z } from 'zod'
import { drillSchema, type Drill } from '../domain/schema'
import type { Conditions, Summary } from '../domain/score'

/**
 * 成绩历史，存在 IndexedDB。只写入练习参数、训练条件与成绩摘要，
 * 不写入玩家、回合、地图、录像时间点或文件名。
 */
const DB = 'roundlab'
const STORE = 'results'
const MAX_RESULTS = 500

const summarySchema: z.ZodType<Summary> = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('angle'),
    trials: z.number(),
    hits: z.number(),
    misses: z.number(),
    timeouts: z.number(),
    hitRate: z.number(),
    medianHitMs: z.number().nullable(),
    biasRight: z.number().nullable(),
    biasUp: z.number().nullable(),
  }),
  z.strictObject({ mode: z.literal('warmup'), shots: z.number(), hits: z.number(), accuracy: z.number().nullable() }),
])
const conditionsSchema: z.ZodType<Conditions> = z.strictObject({
  degPerCount: z.number().positive(),
  hFovDeg: z.number().positive(),
  input: z.enum(['raw', 'adjusted']),
})
const resultSchema = z.strictObject({
  key: z.string(),
  at: z.number(),
  conditions: conditionsSchema,
  summary: summarySchema,
  /** 角度练习的参数，用于从历史里再练一次。热身为 null。 */
  drill: drillSchema.nullable(),
})
export type StoredResult = {
  key: string
  at: number
  conditions: Conditions
  summary: Summary
  drill: Drill | null
}

const request = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

const openDb = (): Promise<IDBDatabase> => {
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { autoIncrement: true })
  return request(r)
}

const withStore = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => Promise<T>): Promise<T> => {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, mode)
    const finished = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
    finished.catch(() => {})
    const value = await fn(tx.objectStore(STORE))
    await finished
    return value
  } finally {
    db.close()
  }
}

// 隐私模式或配额已满时 IndexedDB 不可用，退化为只在本次打开期间有效。
let memory: StoredResult[] | null = null

/** 按时间从旧到新。损坏或旧格式的条目跳过。 */
export const listResults = async (): Promise<StoredResult[]> => {
  if (memory) return [...memory]
  try {
    const rows = await withStore('readonly', (s) => request(s.getAll()))
    return rows.flatMap((r) => {
      const p = resultSchema.safeParse(r)
      return p.success ? [p.data] : []
    })
  } catch {
    memory = []
    return []
  }
}

/** 存入新成绩，返回同条件下的上一次成绩。 */
export const saveResult = async (result: StoredResult): Promise<Summary | null> => {
  const all = await listResults()
  const prev = all.findLast((r) => r.key === result.key)?.summary ?? null
  if (memory) {
    memory = [...memory, result].slice(-MAX_RESULTS)
    return prev
  }
  try {
    await withStore('readwrite', async (s) => {
      await request(s.add(result))
      const keys = await request(s.getAllKeys())
      for (const k of keys.slice(0, -MAX_RESULTS)) s.delete(k)
    })
  } catch {
    memory = [...all, result]
  }
  return prev
}

export const clearResults = async (): Promise<void> => {
  if (memory) memory = []
  else await withStore('readwrite', (s) => request(s.clear()))
}

export type ResultGroup = { key: string; drill: Drill | null; conditions: Conditions; results: StoredResult[] }

/**
 * 同一练习且同一条件归为一组，最近练过的在前，组内从新到旧。
 * 热身每次换靶位，只按条件归组，否则每次都单独成组。成绩页的「对比上次」仍要求靶位相同。
 */
export const groupResults = (all: StoredResult[]): ResultGroup[] => {
  const groups = new Map<string, ResultGroup>()
  for (const r of [...all].sort((a, b) => b.at - a.at)) {
    const key = r.drill ? r.key : `warmup|${JSON.stringify(r.conditions)}`
    const g = groups.get(key)
    if (g) g.results.push(r)
    else groups.set(key, { key, drill: r.drill, conditions: r.conditions, results: [r] })
  }
  return [...groups.values()]
}
