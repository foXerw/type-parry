import type { Chart, Cue } from './charts.ts'
export const modes = ['节奏对线', '自由回应', '键盘训练', '轻松对线'] as const
export type Mode = 0 | 1 | 2 | 3
export type Grade = 'miss' | 'perfect' | 'great'
export type Turn = { ms: number; value: string; action: 'reply' | 'ignore' | 'timeout' }
export type Stats = {
  score: number
  combo: number
  best: number
  chain: number
  perfect: number
  great: number
  miss: number
  chars: number
  count: number
  ready: number
}
export function initial(): Stats {
  return {
    score: 0,
    combo: 0,
    best: 0,
    chain: 0,
    perfect: 0,
    great: 0,
    miss: 0,
    chars: 0,
    count: 0,
    ready: 0,
  }
}
export function clean(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{Z}\p{C}\s]/gu, '')
}
export const beat = (chart: Chart) => 60000 / chart.bpm
export const onBeat = (ms: number, b: number) => Math.abs(ms / b - Math.round(ms / b)) * b <= 95
export const budget = (chart: Chart, mode: Mode) =>
  mode === 2 ? Infinity : Math.round(beat(chart) * chart.beats * (mode === 3 ? 1.6 : 1))
export const length = (chart: Chart, mode: Mode) => (mode === 2 ? Infinity : chart.seconds * 1000)
export const cueAt = (chart: Chart, stats: Stats) => chart.cues[stats.count % chart.cues.length]
export function check(c: Cue, mode: Mode, value: string) {
  const v = clean(value)
  if (c.ignore) return c.skill === '给对方空间' ? '请按 Tab 给对方空间' : '本回合请无视'
  if (!v) return '请输入回应'
  if (v === clean(c.reply)) return ''
  if (mode !== 1) return '和模板不一致'
  if (v.length < 4 || new Set(v).size < 3 || /(.)\1{3}/u.test(v) || v === clean(c.text))
    return '请用完整短句回应'
  if (c.block?.some((k) => v.includes(clean(k)))) return '命中排除词'
  const missing = c.groups.find((g) => !g.some((k) => v.includes(clean(k))))
  return missing ? '缺少「' + missing.slice(0, 3).join(' / ') + '」' : ''
}
export function judge(chart: Chart, mode: Mode, s: Stats, t: Turn) {
  const c = cueAt(chart, s),
    b = beat(chart),
    spent = t.ms - s.ready,
    limit = budget(chart, mode)
  const why =
    t.action === 'timeout'
      ? '超时'
      : t.action === 'ignore'
        ? c.ignore
          ? ''
          : '需要回应'
        : check(c, mode, t.value)
  const accurate = onBeat(t.ms, b)
  const grade: Grade = why ? 'miss' : mode === 2 || accurate ? 'perfect' : 'great'
  const chars = why || c.ignore ? 0 : [...clean(t.value)].length
  const combo = why ? 0 : s.combo + (c.ignore ? 1 : mode === 1 ? [...clean(c.reply)].length : chars)
  const chain = why ? 0 : s.chain + 1
  const points = why
    ? 0
    : Math.round(
        (700 + (grade === 'perfect' ? 300 : 0) + 250 * Math.max(0, 1 - spent / limit)) *
          (1 + Math.min(20, s.chain) * 0.05),
      )
  const stats = {
    ...s,
    score: s.score + points,
    chars: s.chars + chars,
    count: s.count + 1,
    combo,
    chain,
    best: Math.max(s.best, combo),
    [grade]: s[grade] + 1,
    ready: t.ms + Math.round(b * 1.5),
  }
  return { stats, grade, points, why }
}
// Never trust a submitted total. Reconstruct the entire timeline.
export function replay(chart: Chart, mode: Mode, turns: Turn[]) {
  if (!Array.isArray(turns) || turns.length > 240 || mode >= 2) throw Error('invalid run')
  let s = initial()
  for (const t of turns) {
    const due = s.ready + budget(chart, mode)
    if (
      !Number.isSafeInteger(t.ms) ||
      t.ms >= length(chart, mode) ||
      t.ms > due ||
      t.ms < s.ready + 150 ||
      !['reply', 'timeout', 'ignore'].includes(t.action) ||
      typeof t.value !== 'string' ||
      t.value.length > 100 ||
      (t.action === 'timeout' && t.ms !== due) ||
      (t.action !== 'timeout' && t.ms === due) ||
      (t.action !== 'reply' && t.value !== '') ||
      (t.action === 'reply' && !clean(t.value))
    )
      throw Error('invalid turn')
    s = judge(chart, mode, s, t).stats
  }
  if (s.ready + budget(chart, mode) < length(chart, mode)) throw Error('unfinished')
  return s
}
function str(x: unknown, n: number, empty = false): string {
  if (typeof x !== 'string' || (!empty && !x.trim()) || x.length > n || /[\p{Cc}\p{Cf}]/u.test(x))
    throw Error('文字为空、过长或包含控制符')
  return x.trim()
}
function num(x: unknown, min: number, max: number) {
  if (typeof x !== 'number' || !Number.isInteger(x) || x < min || x > max)
    throw Error('数值须在 ' + min + ' 到 ' + max + ' 之间')
  return x
}
function words(arr: string[]) {
  if (!Array.isArray(arr) || !arr.length || arr.length > 12) throw Error('每组需 1–12 个关键词')
  return arr.map((w) => {
    if (!clean(str(w, 16))) throw Error('关键词无效')
    return w.trim()
  })
}
export function validate(c: Chart): Chart {
  if (!Array.isArray(c?.cues) || !c.cues.length || c.cues.length > 48)
    throw Error('每张话谱需 1–48 条消息')
  const cues = c.cues.map((q): Cue => {
    const text = str(q.text, 60)
    if (q.ignore === true) return { text, ignore: true, skill: '完美无视', reply: '', groups: [] }
    if (!Array.isArray(q.groups) || !q.groups.length || q.groups.length > 5)
      throw Error('请填写 1–5 组关键词')
    if (!clean(str(q.reply, 36))) throw Error('回应无效')
    return {
      text,
      skill: str(q.skill, 24),
      reply: q.reply.trim(),
      groups: q.groups.map(words),
      block: q.block?.length ? words(q.block) : [],
    }
  })
  return {
    title: str(c.title, 16),
    author: str(c.author, 12),
    art: num(c.art, 0, 2),
    seconds: num(c.seconds, 15, 180),
    beats: num(c.beats, 8, 64),
    bpm: num(c.bpm, 60, 200),
    cues,
  }
}
