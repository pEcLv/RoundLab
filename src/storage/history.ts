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

/** 没写进 IndexedDB 的成绩，只在本次打开期间有效。每次仍先试数据库，偶发错误不会让后面的成绩都丢掉。 */
let unsaved: StoredResult[] = []

export const UNSAVED = '这次成绩没能存进浏览器，关闭页面后会丢失。可能是无痕模式或存储空间已满。'

/** 按时间从旧到新。损坏或旧格式的条目跳过。readable 为假时只有本次打开后的成绩。 */
export const listResults = async (): Promise<{ results: StoredResult[]; readable: boolean }> => {
  let rows: unknown[] = []
  let readable = true
  try {
    rows = await withStore('readonly', (s) => request(s.getAll()))
  } catch {
    readable = false
  }
  const saved = rows.flatMap((r) => {
    const p = resultSchema.safeParse(r)
    return p.success ? [p.data] : []
  })
  return { results: [...saved, ...unsaved].sort((a, b) => a.at - b.at), readable }
}

/** 存入新成绩。prev 是同条件下的上一次成绩，saved 为假表示没能写入数据库。 */
export const saveResult = async (result: StoredResult): Promise<{ prev: Summary | null; saved: boolean }> => {
  const { results } = await listResults()
  const prev = results.findLast((r) => r.key === result.key)?.summary ?? null
  try {
    await withStore('readwrite', async (s) => {
      await request(s.add(result))
      const keys = await request(s.getAllKeys())
      for (const k of keys.slice(0, -MAX_RESULTS)) s.delete(k)
    })
    return { prev, saved: true }
  } catch {
    unsaved = [...unsaved, result].slice(-MAX_RESULTS)
    return { prev, saved: false }
  }
}

/** 数据库清不掉时抛错，由界面如实告知。 */
export const clearResults = async (): Promise<void> => {
  unsaved = []
  await withStore('readwrite', (s) => request(s.clear()))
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
