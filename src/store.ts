import { standard, type Level } from './dialogue/levels'
import { validPosition, deckVersion, type Position } from './library/deck'
import { settings } from './audio'
import type { Chart } from './charts'
import type { Stats, Mode, Turn } from './rules'
export function get<T>(key: string, def: T): T {
  try {
    return JSON.parse(localStorage.getItem('tp:' + key) ?? 'null') ?? def
  } catch {
    return def
  }
}
export function put(key: string, v: unknown) {
  try {
    localStorage.setItem('tp:' + key, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
Object.assign(settings, get('settings', {}))
export const fmt = (n: number) => n.toLocaleString('en-US')
export const boardKey = (c: Chart, m: Mode, level: Level = standard) =>
  'records:' + m + ':' + (level === standard ? '' : 'level' + level + ':') + JSON.stringify(c)
export type RecordRow = { name: string; score: number; best: number; date: string }
export type Run = {
  chart: Chart
  stats: Stats
  turns: Turn[]
  elapsed: number
  ticket?: string
  retries: number
  name: string
}
export async function api<T>(url: string, data?: unknown): Promise<T> {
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
  if (!res.ok) throw Error('网络请求失败')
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
