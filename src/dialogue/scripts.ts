import { line, type Cue } from '../charts.ts'
import { calm } from './calm.ts'
import { discuss } from './discuss.ts'
import { pressure } from './pressure.ts'
import { fire } from './fire.ts'
import { topics } from './topics.ts'
import type { Level } from './levels.ts'

export const scripts = { 1: calm, 2: discuss, 4: pressure, 5: fire }
export function exchange(
  level: Exclude<Level, 3>,
  stage: number,
  family: number,
  index: number,
): Cue {
  const script = scripts[level]
  const theme = Math.floor(family / 8)
  const word = topics[stage][theme][index]
  const fill = (s: string) => s.replaceAll('@', word)
  if (theme === 8) {
    return {
      text: fill(script.pauses[family - 64]),
      reply: '',
      skill: level < 3 ? '给对方空间' : '完美无视',
      groups: [],
      ignore: true,
    }
  }
  const [skill, prompt, reply, keys] = script.topics[theme][family % 8]
  return line(fill(prompt), fill(reply), skill, fill(keys))
}
