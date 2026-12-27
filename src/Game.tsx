import { label, type Level } from './dialogue/levels'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Pause,
  Play,
  SkipForward,
  CornerDownLeft,
  RotateCcw,
  LogOut,
  AudioLines,
  Timer,
  Flame,
  Bolt,
} from 'lucide-react'
import { type Chart, stages } from './charts'
import {
  beat,
  budget,
  check,
  clean,
  cueAt,
  initial,
  judge,
  length,
  modes,
  type Mode,
  type Turn,
} from './rules'
import { clock, play, finishSound, unlock, settings } from './audio'
import { deal } from './library/deck'
import { portable, api, fmt, nextPosition, markSeen, type Run } from './store'
import './game.css'

type Props = {
  chart: Chart
  mode: Mode
  level: Level
  official: boolean
  name: string
  volume: ReactNode
  exit: () => void
  end: (r: Run) => void
}
function time(ms: number) {
  const secs = Math.ceil(ms / 1000)
  return [Math.floor(secs / 60), secs % 60].map((n) => String(n).padStart(2, '0')).join(':')
}
export default function Game(props: Props) {
  const [round, set] = useState(0)
  return <Match key={round} {...props} restart={() => set(round + 1)} />
}
function Match({
  chart: baseChart,
  mode,
  official,
  level,
  name,
  volume,
  exit,
  end,
  restart,
}: Props & { restart: () => void }) {
  const view = window.visualViewport
  const [height, resize] = useState(() => view?.height ?? window.innerHeight)
  useEffect(() => {
    function measure() {
      resize(view?.height ?? window.innerHeight)
    }
    view?.addEventListener('resize', measure)
    window.addEventListener('resize', measure)
    return () => {
      view?.removeEventListener('resize', measure)
      window.removeEventListener('resize', measure)
    }
  }, [view])
  const stage = stages.indexOf(baseChart)
  const [position] = useState(() => (official ? nextPosition(stage, level) : null))
  const [chart] = useState(() => (position ? deal(stage, position, mode === 2, level) : baseChart))
  const b = beat(chart),
    limit = budget(chart, mode),
    total = length(chart, mode)
  const [s, display] = useState(initial),
    [ms, tick] = useState(-4 * b),
    [value, type] = useState(''),
    [paused, pause] = useState(false)
  const [hint, warn] = useState(''),
    [hit, show] = useState<ReturnType<typeof judge>>()
  const input = useRef<HTMLInputElement>(null),
    ime = useRef(false)
  const session = useRef({
    stats: s,
    turns: [] as Turn[],
    base: 0,
    frozen: -4 * b,
    done: false,
    retries: 0,
    paused: false,
    invalidated: false,
    playback: undefined as ReturnType<typeof play>,
    readyTone: false,
    ticket: '',
  }).current
  const c = cueAt(chart, s),
    pending = ms < s.ready,
    training = mode === 2,
    free = mode === 1
  useEffect(() => {
    // The initial message is already visible during count-in. Do not consume
    // unplayed prompts merely because a run has been allocated.
    if (position && (!pending || s.count === 0) && s.count < chart.cues.length)
      markSeen(stage, position, s.count + 1, level)
  }, [stage, position, s.count, pending, chart, level])
  const cue = clean(c.reply),
    typed = clean(value)
  const prefix = [...cue].findIndex((a, i) => a !== [...typed][i])
  const progress = free || c.ignore || pending ? 0 : prefix < 0 ? [...cue].length : prefix
  const combo = s.combo + progress
  const remain = s.ready + limit - ms
  const last = session.turns.at(-1)
  const [trainingErrors, errors] = useState(0)
  const [masked, mask] = useState(false)
  const [attempted, attempt] = useState(false)
  const offset = last ? Math.round(last.ms - Math.round(last.ms / b) * b) : 0
  function focus() {
    if (!session.paused) input.current?.focus({ preventScroll: true })
  }
  function tap(erase = false) {
    if (settings.keys && !session.paused && !pending && !c.ignore)
      session.playback?.kit.key(clock() / 1000, s.combo, erase)
  }
  function edit(v: string, erasing = false) {
    type(v)
    warn('')
    // Virtual keyboards may only emit input events. Never assess uncommitted pinyin.
    tap(erasing)
    if (ime.current || pending || session.paused || c.ignore) return
    const ready = !check(c, mode, v)
    if (ready && !session.readyTone) session.playback?.kit.ready(clock() / 1000)
    session.readyTone = ready
  }
  function stop() {
    session.playback?.stop()
    session.done = true
  }
  function finish() {
    if (session.done) return
    stop()
    const { count, miss } = session.stats
    finishSound(chart.art, chart.bpm, count > 0 && !miss && !session.retries)
    end({
      chart,
      name,
      stats: session.stats,
      turns: session.turns,
      elapsed: training ? session.stats.ready : total,
      retries: session.retries,
      ticket: session.ticket,
    })
  }
  function toggle() {
    if (session.done) return
    if (session.paused) {
      unlock()
      session.paused = false
      session.base = clock() - session.frozen
      session.playback = play(
        chart.bpm,
        chart.art,
        session.frozen,
        () => session.stats.combo,
        total,
      )
      pause(false)
      requestAnimationFrame(focus)
    } else {
      session.frozen = clock() - session.base
      session.paused = true
      session.invalidated = true
      session.ticket = ''
      session.playback?.stop()
      pause(true)
      ime.current = false
    }
  }
  function record(t: Turn) {
    const result = judge(chart, mode, session.stats, t)
    const oldCombo = session.stats.combo
    session.stats = result.stats
    session.turns.push(t)
    session.readyTone = false
    session.playback?.kit.judge(
      clock() / 1000,
      result.grade,
      t.action,
      oldCombo,
      result.stats.combo,
    )
    attempt(false)
    show(result)
    display(result.stats)
    type('')
    warn('')
    ime.current = false
    tick(t.ms)
  }
  function submit(action: 'reply' | 'ignore') {
    if (session.paused || session.done || ime.current) return
    const now = Math.floor(clock() - session.base),
      st = session.stats
    if (now < st.ready + 150 || now >= total || now >= st.ready + limit) return
    const c = cueAt(chart, st)
    const v = input.current?.value ?? ''
    if (action === 'reply' && !clean(v)) {
      warn(c.ignore ? '请按 Tab 跳过' : '请先输入回应')
      focus()
      return
    }
    if (
      training &&
      ((action === 'ignore' && !c.ignore) || (action === 'reply' && check(c, mode, v)))
    ) {
      errors(++session.retries)
      attempt(true)
      warn('检查模板后再试 · 已重试 ' + session.retries + ' 次')
      session.playback?.kit.judge(clock() / 1000, 'miss', action, 0, 0)
      focus()
      return
    }
    record({ ms: now, value: action === 'ignore' ? '' : v, action })
    focus()
  }
  useEffect(() => {
    if (!portable && official && mode < 2)
      api<{ ticket: string }>('start', { stage, mode, position, level })
        .then((r) => {
          if (!session.paused && !session.done && !session.invalidated) session.ticket = r.ticket
        })
        .catch(() => {})
    session.base = clock() + 4 * b
    session.playback = play(chart.bpm, chart.art, -4 * b, () => session.stats.combo, total)
    let frame = 0
    function loop() {
      if (session.done) return
      if (!session.paused) {
        const now = Math.floor(clock() - session.base)
        while (session.stats.ready + limit <= now && session.stats.ready + limit < total)
          record({ action: 'timeout', ms: session.stats.ready + limit, value: '' })
        if (
          now >= total ||
          (training && session.stats.count === chart.cues.length && now >= session.stats.ready)
        ) {
          finish()
          return
        }
        tick(now)
      }
      frame = requestAnimationFrame(loop)
    }
    function hide() {
      if (document.hidden && !session.paused) toggle()
    }
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229 || ime.current) return
      if (e.key === 'Escape' && !e.repeat) {
        toggle()
        return
      }
      if (session.paused) return
      if (e.key === 'Tab' && !e.shiftKey && cueAt(chart, session.stats).ignore) {
        e.preventDefault()
        if (!e.repeat) submit('ignore')
      }
    }
    loop()
    focus()
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('keydown', key)
    return () => {
      stop()
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('keydown', key)
    }
  }, [])
  const phase = Math.max(0, (ms / b) % 1)
  return (
    <main
      className={
        'game heat' +
        (combo >= 50 ? 3 : combo >= 30 ? 2 : combo >= 12 ? 1 : 0) +
        (height < 620 ? ' compact' : '')
      }
      style={{ '--view-height': height + 'px' } as React.CSSProperties}
      onClick={focus}
    >
      <div className="back" style={{ backgroundPosition: chart.art * 50 + '% center' }} />
      <div className="hud">
        <img src="/mark.svg" width="46" alt="" />
        <strong>{chart.title}</strong>
        <span>{modes[mode]}</span>
        {official && <em className="match-level">{label(level)}</em>}
        <i />
        <Timer size={20} />
        <b>{time(training ? Math.max(0, ms) : total - ms)}</b>
        {volume}
        <button title="暂停" onClick={toggle}>
          <Pause />
        </button>
      </div>
      <div className="track">
        <i
          style={{
            width: (training ? s.count / chart.cues.length : Math.max(ms, 0) / total) * 100 + '%',
          }}
        />
      </div>
      <div className="field">
        <div className="scoreline">
          <div>
            <small>SCORE</small>
            {fmt(s.score).padStart(7, '0')}
          </div>
          <div className="combo" key={combo}>
            <Flame fill="currentColor" />
            {combo}
            <small>COMBO</small>
          </div>
          <div>
            <small>PARRY</small>× {s.chain}
          </div>
        </div>
        <div className="duel" key={s.count}>
          <div className="opponent">
            <Bolt size={17} fill="currentColor" />
            {chart.author}
            <em> // {String(s.count + 1).padStart(2, '0')}</em>
          </div>
          <h2>{c.text}</h2>
          <div className="row">
            <b>{c.skill}</b>
            <i />
            {training && !c.ignore && (
              <button onClick={() => mask(!masked)}>{masked ? '显示模板' : '隐藏部分字'}</button>
            )}
            {!training && (
              <span>{(Math.max(0, Math.min(limit, remain, total - ms)) / 1000).toFixed(1)} s</span>
            )}
          </div>
          <div className="track">
            <i
              style={{
                width:
                  (training ? 1 : Math.min(1, remain / limit, (total - ms) / limit)) * 100 + '%',
              }}
            />
          </div>
          <div className="target">
            {c.ignore ? (
              c.skill === '给对方空间' ? (
                '尊重暂停，按 Tab 不再追问'
              ) : (
                '不接挑衅，按 Tab 无视'
              )
            ) : free ? (
              <div className="keys">
                {c.groups.map((group, i) => (
                  <span
                    key={i}
                    className={group.some((word) => typed.includes(clean(word))) ? 'yes' : ''}
                  >
                    {group.join(' / ')}
                  </span>
                ))}
              </div>
            ) : (
              [...cue].map((k, i) => (
                <span
                  key={i}
                  className={i < progress ? 'yes' : i < [...typed].length ? 'wrong' : ''}
                >
                  {masked && !attempted && i % 2 === 1 && i >= progress ? '＿' : k}
                </span>
              ))
            )}
          </div>
        </div>
        <div className="lane">
          <div style={{ left: phase * 50 + '%' }} />
          <div style={{ right: phase * 50 + '%' }} />
          <i style={{ opacity: phase > 0.8 || phase < 0.2 ? 1 : 0.5 }} />
        </div>
        <div className="entry">
          <b>❯</b>
          <input
            ref={input}
            aria-label="回应"
            maxLength={100}
            value={value}
            autoComplete="off"
            enterKeyHint="send"
            spellCheck={false}
            readOnly={pending || !!c.ignore || paused}
            placeholder={
              c.ignore
                ? '本回合无需输入'
                : free
                  ? '每组任选一词，至少四个字'
                  : '输入上方回应，按回车反击'
            }
            onCompositionStart={() => (ime.current = true)}
            onCompositionEnd={(e) => {
              ime.current = false
              edit(e.currentTarget.value)
            }}
            onPaste={(e) => {
              if (!training) {
                e.preventDefault()
                warn('挑战中请手动输入')
              }
            }}
            onDrop={(e) => e.preventDefault()}
            onChange={(e) =>
              edit(e.target.value, (e.nativeEvent as InputEvent).inputType?.startsWith('delete'))
            }
            onKeyDown={(e) => {
              if (
                !e.ctrlKey &&
                !e.metaKey &&
                !e.altKey &&
                /^(Key[A-Z]|Digit[0-9]|Space|Backspace|Delete)$/.test(e.code)
              )
                tap(e.code === 'Backspace' || e.code === 'Delete')
              if (
                e.key === 'Enter' &&
                !e.repeat &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault()
                submit('reply')
              }
            }}
          />
          {c.ignore ? (
            <button onClick={() => submit('ignore')}>
              {c.skill === '给对方空间' ? '留白' : '无视'} <kbd>TAB</kbd>
              <SkipForward size={18} />
            </button>
          ) : (
            <button onClick={() => submit('reply')}>
              反击 <CornerDownLeft size={20} />
            </button>
          )}
        </div>
        <div className="guidance" role={hint ? 'status' : undefined}>
          {hint || (
            <>
              <AudioLines size={18} />
              {chart.bpm} BPM　
              {training
                ? '不限时练习 · ' +
                  s.count +
                  ' / ' +
                  chart.cues.length +
                  ' · 重试 ' +
                  trainingErrors
                : '光标重合时提交 · ESC 暂停'}
            </>
          )}
        </div>
      </div>
      <div className="judge-stats">
        <span>PERFECT　{s.perfect}</span>
        <span>GREAT　{s.great}</span>
        <span>MISS　{s.miss}</span>
      </div>
      {pending && !paused && (
        <div
          className={'flash ' + (hit?.grade ?? '')}
          key={s.count}
          style={{ animationDuration: b * 1.5 + 'ms' }}
        >
          <strong key={hit ? 0 : Math.ceil(-ms / b)}>
            {hit ? hit.grade.toUpperCase() : Math.ceil(-ms / b)}
          </strong>
          <b>{hit ? hit.why || '+' + fmt(hit.points) : modes[mode]}</b>
          {hit && hit.points > 0 && (
            <>
              <div className="offset">
                {training
                  ? '命中'
                  : Math.abs(offset) < 15
                    ? '正拍'
                    : (offset < 0 ? '提前 ' : '晚了 ') + Math.abs(offset) + ' ms'}
                　/　{combo} COMBO
              </div>
              {!settings.reduced && (
                <div className="strike">
                  {last?.action === 'ignore'
                    ? chart.cues[(s.count - 1) % chart.cues.length].skill
                    : last?.value.slice(0, 16)}
                </div>
              )}
            </>
          )}
          {hit &&
            hit.points > 0 &&
            !settings.reduced &&
            Array.from({ length: 26 }, (_, i) => (
              <i
                key={i}
                style={{
                  transform: 'rotate(' + i * 137 + 'deg) translateX(' + (13 + (i % 8) * 2) + 'vw)',
                }}
              />
            ))}
        </div>
      )}
      {paused && (
        <div className="veil" onClick={(e) => e.stopPropagation()}>
          <div className="panel">
            <h2>对战暂停</h2>
            <p>本局成绩仅保存在本机</p>
            <button className="option on" onClick={toggle}>
              <Play />
              继续对战
            </button>
            <button className="option" onClick={restart}>
              <RotateCcw />
              重新开始
            </button>
            <button className="option" onClick={exit}>
              <LogOut />
              回到大厅
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
