import { standard, type Level } from './dialogue/levels'
import { validPosition, deckVersion, type Position } from './library/deck'
import { settings } from './audio'
import type { Chart } from './charts'
import type { Stats, Mode, Turn } from './rules'
export const portable =
  document.documentElement.dataset.portable === 'true' || location.protocol === 'file:'
const memory = new Map<string, unknown>()
export function get<T>(key: string, def: T): T {
  if (memory.has(key)) return memory.get(key) as T
  try {
    return JSON.parse(localStorage.getItem('tp:' + key) ?? 'null') ?? def
  } catch {
    return def
  }
}
export function put(key: string, v: unknown) {
  try {
    localStorage.setItem('tp:' + key, JSON.stringify(v))
    memory.delete(key)
    return true
  } catch {
    memory.set(key, v)
    return false
  }
}
const saved = get<Partial<typeof settings>>('settings', {})
for (const key of ['music', 'effects'] as const) {
  const v = saved[key]
  if (typeof v === 'number' && v >= 0 && v <= 100) settings[key] = v
}
for (const key of ['keys', 'muted', 'reduced'] as const) {
  if (typeof saved[key] === 'boolean') settings[key] = saved[key]
}
export const fmt = (n: number) => n.toLocaleString('en-US')
export const boardKey = (c: Chart, m: Mode, level: Level = standard) =>
  'records:' + m + ':' + (level === standard ? '' : 'level' + level + ':') + JSON.stringify(c)
export type RecordRow = { id?: string; name: string; score: number; best: number; date: string }
export type Run = {
  saved?: boolean
  previousBest?: number
  chart: Chart
  stats: Stats
  turns: Turn[]
  elapsed: number
  ticket?: string
  retries: number
  name: string
}
export async function api<T>(url: string, data?: unknown): Promise<T> {
  if (portable) throw Error('离线版仅支持本机游玩')
  const res = await fetch('/api/' + url, {
    signal: AbortSignal.timeout(5000),
    ...(data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
      : {}),
  })
  if (!res.ok)
    throw Error(
      res.status === 429
        ? '操作太频繁，请稍后重试'
        : res.status === 400
          ? '提交信息不符合要求或凭证已失效'
          : '暂时无法连接服务器',
    )
  return res.json()
}

// Only the deck seed and the next position are saved, never the typed answers.

const inMemory = new Map<string, Position>()
const deckKey = (stage: number, level: Level) =>
  'deck:' + deckVersion + ':' + stage + (level === standard ? '' : ':' + level)
export function nextPosition(stage: number, level: Level): Position {
  const key = deckKey(stage, level)
  const saved = get<Position | undefined>(key, undefined)
  const local = inMemory.get(key)
  if (validPosition(saved) && (!local || saved.seed !== local.seed || saved.cursor >= local.cursor))
    return saved
  return local ?? { seed: crypto.getRandomValues(new Uint32Array(1))[0] || 1, cursor: 0 }
}
export function markSeen(stage: number, start: Position, seen: number, level: Level) {
  const key = deckKey(stage, level)
  const position = { seed: start.seed, cursor: start.cursor + seen }
  const saved = get<Position | undefined>(key, undefined)
  if (validPosition(saved) && saved.seed === position.seed && saved.cursor >= position.cursor)
    return
  inMemory.set(key, position)
  put(key, position)
}
