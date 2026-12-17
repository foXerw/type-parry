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
export const boardKey = (c: Chart, m: Mode) => 'records:' + m + ':' + JSON.stringify(c)
export type RecordRow = { name: string; score: number; best: number; date: string }
export type Run = {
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
