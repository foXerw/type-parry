import { exchange } from '../dialogue/scripts.ts'
import { standard, type Level } from '../dialogue/levels.ts'
import { line, stages, type Cue, type Chart } from '../charts.ts'
import { arena } from './arena.ts'
import { comments } from './comments.ts'
import { office } from './office.ts'
import { baits, extras, taunts } from './special.ts'

// Each subject is either one term (@) or a linked pair (@:#).
export type Pack = {
  subjects: string
  lines: [prompt: string, answer: string, skill: string, keys: string][]
}
const packs = [arena, comments, office]
const variants = 24
const rows = 70
export const poolSize = rows * variants
export const deckVersion = 'mix1'
export type Position = { seed: number; cursor: number }
export function validPosition(p?: Position): p is Position {
  return (
    !!p &&
    Number.isInteger(p.seed) &&
    p.seed > 0 &&
    p.seed <= 0xffffffff &&
    Number.isSafeInteger(p.cursor) &&
    p.cursor >= 0 &&
    p.cursor < 1e10
  )
}

function expand(pack: Pack) {
  const topics = pack.subjects.split(' ')
  if (topics.length !== variants || pack.lines.length !== 8)
    throw Error('Bad pack size: ' + topics[0] + ' ' + topics.length)
  return pack.lines.map(([text, reply, skill, keys]) =>
    topics.map((topic) => {
      const [subject, detail] = topic.split(':')
      const fill = (v: string) => v.replaceAll('@', subject).replaceAll('#', detail)
      return line(fill(text), fill(reply), skill, fill(keys))
    }),
  )
}

export const libraries = packs.map((stage, i) => {
  const sets = stage.flatMap(expand)
  sets.push([...stages[i].cues, ...extras[i]])
  for (const template of taunts)
    sets.push(
      baits[i].split(' ').map((word): Cue => ({
        text: template.replace('@', word),
        reply: '',
        skill: '完美无视',
        groups: [],
        ignore: true,
      })),
    )
  return sets
})

// Fixed integer PRNG so the browser and Node can recreate any part of the same deck.
function shuffle(n: number, seed: number) {
  const result = Array.from({ length: n }, (_, i) => i)
  let x = seed || 1
  for (let i = n - 1; i > 0; i--) {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    const j = (x >>> 0) % (i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
const specials = [7, 19, 31, 43, 55, 67]
export function draw(
  stage: number,
  { seed, cursor }: Position,
  count: number,
  level: Level = standard,
) {
  const getCue = (family: number, index: number) =>
    level === standard ? libraries[stage][family][index] : exchange(level, stage, family, index)
  const order = shuffle(8, seed)
  const frames = order.map((i) => shuffle(8, seed + 17 * i))
  const topics = order.map((i) => shuffle(variants, seed + 97 * i))
  const specialOrder = shuffle(6, seed)
  const rare = shuffle(variants, seed + 253)
  const cues: Cue[] = []
  // One frame per pack in each group of eight. Consecutive frames in the
  // same pack take subjects three positions apart, advancing by one per pass.
  while (cues.length < count) {
    const index = cursor + cues.length,
      pass = Math.floor(index / rows),
      offset = index % rows
    const special = specials.indexOf(offset)
    if (special >= 0) {
      cues.push(getCue(64 + specialOrder[special], rare[(pass + special * 4) % variants]))
      continue
    }
    const regular = offset - specials.filter((i) => i < offset).length
    const group = Math.floor(regular / 8),
      slot = regular % 8
    // Vary the order within each two-group block without clustering siblings.
    const flip = (Math.imul(pass + seed, 0x9e3779b1) >>> (slot * 4 + Math.floor(group / 2))) & 1
    const frame = frames[slot][group ^ flip]
    const topic = topics[slot][(frame * 3 + pass) % variants]
    cues.push(getCue(8 * order[slot] + frame, topic))
  }
  return cues
}
export function deal(
  stage: number,
  position: Position,
  training: boolean,
  level: Level = standard,
): Chart {
  // At 160 BPM and the minimum 150ms input time a 90s round cannot exceed 127 cues.
  return {
    ...stages[stage],
    author: stage === 0 && level <= 2 ? '队友打野' : stages[stage].author,
    cues: draw(stage, position, training ? 12 : 128, level),
  }
}
