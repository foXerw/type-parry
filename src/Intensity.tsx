import { useState } from 'react'
import { Check, ChevronsRight } from 'lucide-react'
import { levels, standard, explain, type Level } from './dialogue/levels'
import { exchange } from './dialogue/scripts'
import { libraries } from './library/deck'
import { stages } from './charts'
import './intensity.css'

export function Meter({ value }: { value: Level }) {
  return (
    <span className="meter" aria-hidden="true">
      {levels.map((l) => (
        <span className={l.id <= value ? 'lit' : ''} key={l.id} />
      ))}
    </span>
  )
}

// Compare real cues on the same topic across all five levels.
function sample(stage: number, level: Level) {
  if (level === standard)
    return [libraries[0][24][5], libraries[1][0][1], libraries[2][1][1]][stage]
  const rows = [
    [1, 5, 0, 4, 2],
    [40, 41, 0, 40, 40],
    [10, 8, 0, 9, 8],
  ]
  return exchange(level, stage, rows[stage][level - 1], [5, 1, 1][stage])
}
export default function Intensity({
  stage,
  current,
  apply,
}: {
  stage: number
  current: Level
  apply: (v: Level) => void
}) {
  const [level, set] = useState(current)
  const c = sample(stage, level)
  return (
    <>
      <div className="levels">
        <div className="level-list">
          {levels.map((l) => (
            <button
              key={l.id}
              className={level === l.id ? 'chosen' : ''}
              aria-pressed={level === l.id}
              onClick={() => set(l.id)}
            >
              <em>0{l.id}</em>
              {l.name}
              <Meter value={l.id} />
              {level === l.id && <Check size={18} />}
            </button>
          ))}
        </div>
        <section className="exchange" aria-live="polite">
          <div className="row">
            <b>{stages[stage].title}</b>
            <i />
            <small>对话预览</small>
          </div>
          <h3>{levels[level - 1].goal}</h3>
          <p>对方</p>
          <strong>{c.text}</strong>
          <p>你可以说</p>
          <strong className="suggestion">{c.reply}</strong>
          <aside>
            <b>{c.skill}</b>　{explain(c.skill)}
          </aside>
        </section>
      </div>
      <div className="row confirm-level">
        <p>只改变对话内容。打字时限由模式和关卡决定。</p>
        <i />
        <button className="primary" onClick={() => apply(level)}>
          确认选择 <ChevronsRight />
        </button>
      </div>
    </>
  )
}
