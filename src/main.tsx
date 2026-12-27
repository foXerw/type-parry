import Intensity, { Meter } from './Intensity'
import { standard, label, isLevel, type Level } from './dialogue/levels'
import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  Volume2,
  VolumeX,
  Settings,
  Gamepad2,
  Trophy,
  Boxes,
  ChevronsRight,
  ChevronDown,
  CircleHelp,
  X,
  ChevronRight,
  Swords,
  MessagesSquare,
  Keyboard,
  Timer,
  Check,
  Music2,
  Feather,
  Maximize,
  Minimize,
  GraduationCap,
} from 'lucide-react'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import '@fontsource/barlow-condensed/latin-900-italic.css'
import './styles.css'
import { unlock, mix, settings, sound, demos, preview, play as playMusic } from './audio'
import { tracks } from './score'
import { stages, type Chart } from './charts'
import { poolSize } from './library/deck'
import { modes, type Mode } from './rules'
import { portable, get, put, boardKey, type Run, type RecordRow } from './store'
import Game from './Game'
import { Intro, About } from './Guide'
import { version } from '../package.json'
import './release.css'
import { Workshop, Board, Results } from './Panels'

const tips = [
  '照着模板输入，踩准节拍按回车',
  '按招式要求组织语言，每组关键词至少命中一个',
  '不限时抄写模板，内置关卡每轮 12 题',
  '照着模板输入，每题多给 60% 时间，仅计本机榜',
]
const icons = [Swords, MessagesSquare, Keyboard, Feather]
type Panel =
  | '新手教学'
  | '关于与隐私'
  | '激烈程度'
  | '设置'
  | '玩法说明'
  | '排行榜'
  | '话谱工坊'
  | '选择模式'
  | '玩家资料'
function MusicPreview({ chart, unmute }: { chart: Chart; unmute: () => void }) {
  const [listening, setListening] = useState(false)
  useEffect(() => {
    if (!listening) return
    // Start with the drum fill before the first drop.
    const barMs = 240000 / chart.bpm
    const playback = playMusic(chart.bpm, chart.art, barMs * 7, () => 50, Infinity)
    const timer = setTimeout(() => setListening(false), barMs * 8)
    const hide = () => {
      if (document.hidden) setListening(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      playback?.stop()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [listening, chart])
  return (
    <button
      className={'option ' + (listening ? 'on' : '')}
      aria-pressed={listening}
      onClick={() => {
        if (!listening) {
          unlock()
          unmute()
        }
        setListening(!listening)
      }}
    >
      <AudioLines />
      <span>
        {listening ? '停止试听' : '试听高潮段'}
        <small>
          {tracks[chart.art].title} · {chart.bpm} BPM
        </small>
      </span>
      <Music2 />
    </button>
  )
}
function EffectPads({ chart, unmute }: { chart: Chart; unmute: () => void }) {
  const stop = useRef<ReturnType<typeof preview>>(undefined)
  useEffect(() => {
    function silence() {
      stop.current?.()
    }
    const hide = () => {
      if (document.hidden) silence()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      silence()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [chart])
  return (
    <div className="effect-pads" role="group" aria-label="试听打击音效">
      {demos.map((demo, i) => {
        const Icon = [Keyboard, Feather, X, Swords, AudioLines, ChevronsRight][i]
        return (
          <button
            type="button"
            title={'试听' + demo}
            key={demo}
            onClick={() => {
              unlock()
              unmute()
              stop.current?.()
              stop.current = preview(chart.art, chart.bpm, demo)
            }}
          >
            <Icon size={15} />
            {demo}
          </button>
        )
      })}
    </div>
  )
}
function App() {
  const [panel, show] = useState<Panel | null>(null)
  const [stage, pick] = useState(0),
    [mode, choose] = useState<Mode>(0),
    [custom, setCustom] = useState<Chart>()
  const [run, finish] = useState<Run>(),
    [playing, play] = useState(false)
  const [name, rename] = useState(get('name', '玩家 01'))
  const [opts, set] = useState({ ...settings })
  const [full, fullscreen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [choices, setChoices] = useState(() =>
    stages.map((_, i) => {
      const value = get<unknown>('level:' + i, standard)
      return isLevel(value) ? value : standard
    }),
  )
  const level = custom ? standard : choices[stage]
  function apply(value: Level) {
    setChoices(choices.map((choice, i) => (i === stage ? value : choice)))
    put('level:' + stage, value)
    show(null)
    sound('select')
  }
  const chart = custom ?? stages[stage],
    Icon = icons[mode]
  const best = get<RecordRow[]>(boardKey(chart, mode, level), [])[0]?.score
  const start = () => {
    unlock()
    sound('select')
    show(null)
    finish(undefined)
    play(true)
  }
  const update = (patch: Partial<typeof settings>) => {
    Object.assign(settings, patch)
    mix()
    put('settings', settings)
    set({ ...settings })
  }
  const select = (n: number) => {
    setCustom(undefined)
    pick(n)
    sound('select')
  }
  useEffect(() => {
    if (panel) dialog.current?.showModal()
  }, [panel])
  useEffect(() => {
    function fs() {
      fullscreen(!!document.fullscreenElement)
    }
    function key(e: KeyboardEvent) {
      if (panel || playing || run || e.repeat || e.isComposing) return
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        start()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        select((stage + (e.key === 'ArrowLeft' ? 2 : 1)) % 3)
        ;(document.activeElement as HTMLElement)?.blur()
      }
    }
    document.addEventListener('fullscreenchange', fs)
    window.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('fullscreenchange', fs)
      window.removeEventListener('keydown', key)
    }
  })
  const volume = (
    <button
      title={opts.muted ? '开启声音' : '静音'}
      onClick={() => {
        unlock()
        update({ muted: !opts.muted })
        sound('select')
      }}
    >
      {opts.muted ? <VolumeX /> : <Volume2 />}
    </button>
  )
  return (
    <div className={opts.reduced ? 'reduced' : ''} onPointerDown={unlock}>
      {playing ? (
        <Game
          {...{ chart, mode, name, volume, level }}
          official={!custom}
          exit={() => play(false)}
          end={(r) => {
            const key = boardKey(chart, mode, level)
            const row = {
              name,
              score: r.stats.score,
              best: r.stats.best,
              date: new Date().toISOString(),
            }
            const history = get<RecordRow[]>(key, [])
            const saved = put(key, [row, ...history].sort((a, b) => b.score - a.score).slice(0, 30))
            finish({ ...r, saved, previousBest: history[0]?.score ?? 0 })
            play(false)
          }}
        />
      ) : run ? (
        <Results
          {...{ run, chart, mode, start, level }}
          exit={() => finish(undefined)}
          board={() => show('排行榜')}
        />
      ) : (
        <main className="home">
          <header>
            <div className="brand">
              <img src="/mark.svg" alt="" />
              TYPE <em>PARRY</em>
            </div>
            <nav>
              <button className="active" onClick={() => select(0)}>
                <Gamepad2 />
                对战大厅
              </button>
              <button onClick={() => show('排行榜')}>
                <Trophy />
                排行榜
              </button>
              <button onClick={() => show('话谱工坊')}>
                <Boxes />
                话谱工坊
              </button>
            </nav>
            <div className="tools">
              {volume}
              <button title="设置" onClick={() => show('设置')}>
                <Settings />
              </button>
              <button aria-label="玩家资料" className="identity" onClick={() => show('玩家资料')}>
                <i className="avatar" />
                <span>{name}</span>
                <ChevronDown size={15} />
              </button>
            </div>
          </header>
          <div className="art" />
          <div className="sparks">
            {Array.from({ length: 22 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: ((i * 43) % 100) + '%',
                  top: 20 + ((i * 13) % 57) + '%',
                  animationDelay: -i * 0.68 + 's',
                }}
              />
            ))}
          </div>
          <section className="hero">
            <div className="kicker">
              <AudioLines /> RHYTHM TYPING <b>//</b> 节奏打字对决
            </div>
            <h1>
              <img src="/art/title.svg" alt="键招拆招" />
            </h1>
            <div className="tagline">
              以键为刃，以字还击<span>。</span>
            </div>
            <div className="actions">
              <button className="primary start" onClick={start}>
                <ChevronsRight strokeWidth={3} />
                开始对战<kbd>ENTER</kbd>
              </button>
              <button className="secondary" onClick={() => show('选择模式')}>
                <Icon />
                {modes[mode]}
                <ChevronDown size={17} />
              </button>
            </div>
            <div className="intro-row">
              <button onClick={() => show('新手教学')}>
                <GraduationCap size={18} />
                新手教学
                <ChevronRight size={14} />
              </button>
              <span>
                {best
                  ? '本机最高　' + best.toLocaleString('en-US')
                  : portable
                    ? '离线版 · 仅本机'
                    : '免费游玩 · 免注册'}
              </span>
            </div>
          </section>
          <section className="stages">
            <div className="section-title">
              <span className="slashes" />
              选择关卡 <small>STAGE SELECT</small>
              <i />
              <small className="pool-count">
                {custom ? custom.cues.length : poolSize} 条{custom ? '自制' : '内置'}语谱
              </small>
              {!custom && (
                <button
                  className="choose-level"
                  onClick={() => show('激烈程度')}
                  aria-haspopup="dialog"
                >
                  激烈程度 <Meter value={level} />
                  <b>{label(level)}</b>
                  <ChevronDown size={15} />
                </button>
              )}
              <button onClick={() => show('玩法说明')} aria-label="玩法说明">
                <CircleHelp size={17} />
                <span className="help-title">玩法说明</span>
              </button>
            </div>
            <div className="cards">
              {(custom ? [custom, ...stages] : stages).map((c) => {
                const n = stages.indexOf(c),
                  on = c === chart
                return (
                  <button
                    key={n}
                    aria-pressed={on}
                    className={'card ' + (on ? 'selected' : '')}
                    onClick={() => {
                      if (n >= 0) select(n)
                      else show('话谱工坊')
                      ;(document.activeElement as HTMLElement)?.blur()
                    }}
                  >
                    <div className="scene" style={{ backgroundPosition: c.art * 50 + '% 39%' }} />
                    <div className="card-info">
                      <div className="num">{n < 0 ? 'CUSTOM' : 'STAGE  0' + (n + 1)}</div>
                      <strong>{c.title}</strong>
                      <div className="meta">
                        <span>
                          <Music2 />
                          {c.bpm} BPM
                        </span>
                        <span>
                          <Timer />
                          {mode === 2 ? '不限时' : c.seconds + 's'}
                        </span>
                      </div>
                    </div>
                    {on && (
                      <i className="check">
                        <Check size={17} strokeWidth={4} />
                      </i>
                    )}
                    <div className="difficulty">
                      {n < 0 ? '自制' : ['普通', '困难', '极限'][n]}
                      <div>
                        {[0, 1, 2, 3, 4].map((j) => (
                          <i
                            key={j}
                            className={j < 2 + c.art + (c.art === 2 ? 1 : 0) ? 'lit' : ''}
                          />
                        ))}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
          <footer>
            <span>
              <kbd>←</kbd>
              <kbd>→</kbd> 切换关卡
            </span>
            <span>
              <kbd>ENTER</kbd> 开始对战
            </span>
            <i />
            <button onClick={() => show('关于与隐私')}>关于与隐私</button>
            <span>TYPE PARRY　V{version}</span>
            {document.fullscreenEnabled && (
              <button
                title="切换全屏"
                onClick={() =>
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen()
                }
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            )}
          </footer>
        </main>
      )}
      {panel && (
        <dialog
          aria-labelledby="panel-heading"
          ref={dialog}
          onCancel={() => show(null)}
          onClick={(e) => {
            if (e.target === dialog.current) show(null)
          }}
          className={panel === '话谱工坊' || panel === '激烈程度' ? 'wide' : ''}
        >
          <div className="panel">
            <h2 id="panel-heading">
              <span className="slashes" />
              {panel}
              <i />
              <button title="关闭" onClick={() => show(null)}>
                <X />
              </button>
            </h2>
            {panel === '关于与隐私' && <About />}
            {panel === '新手教学' && (
              <Intro
                close={() => show(null)}
                start={() => {
                  choose(3)
                  start()
                }}
              />
            )}
            {panel === '激烈程度' && <Intensity stage={stage} current={level} apply={apply} />}
            {panel === '选择模式' &&
              modes.map((m, i) => {
                const I = icons[i]
                return (
                  <button
                    key={m}
                    className={'option ' + (mode === i ? 'on' : '')}
                    onClick={() => {
                      choose(i as Mode)
                      show(null)
                      sound('select')
                    }}
                  >
                    <I />
                    <span>
                      {m}
                      <small>{tips[i]}</small>
                    </span>
                    {mode === i ? <Check /> : <ChevronRight />}
                  </button>
                )
              })}
            {panel === '设置' && (
              <>
                <MusicPreview
                  chart={chart}
                  unmute={() => {
                    if (opts.muted) update({ muted: false })
                  }}
                />
                <label>
                  背景音乐{' '}
                  <input
                    type="range"
                    value={opts.music}
                    onChange={(e) => update({ music: +e.target.value, muted: false })}
                  />
                  {opts.music}
                </label>
                <label>
                  打击音效{' '}
                  <input
                    type="range"
                    value={opts.effects}
                    onChange={(e) => {
                      update({ effects: +e.target.value, muted: false })
                      sound('key')
                    }}
                  />
                  {opts.effects}
                </label>
                <EffectPads
                  chart={chart}
                  unmute={() => {
                    if (opts.muted) update({ muted: false })
                  }}
                />
                <label>
                  逐键音效
                  <input
                    type="checkbox"
                    checked={opts.keys}
                    onChange={() => update({ keys: !opts.keys })}
                  />
                </label>
                <label>
                  减少动画与闪光{' '}
                  <input
                    type="checkbox"
                    checked={opts.reduced}
                    onChange={() => update({ reduced: !opts.reduced })}
                  />
                </label>
                <label>游戏声音 {volume}</label>
                <button className="link" onClick={() => show('关于与隐私')}>
                  {portable ? '关于与隐私' : '下载离线版 · 关于与隐私'}
                </button>
              </>
            )}
            {panel === '玩家资料' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = String(new FormData(e.currentTarget).get('nick')).trim()
                  if (v) {
                    put('name', v)
                    rename(v)
                    show(null)
                  }
                }}
              >
                <label>
                  玩家昵称
                  <input name="nick" required maxLength={12} defaultValue={name} />
                </label>
                <p>
                  {portable
                    ? '离线版仅在本机显示昵称。'
                    : '用于本机纪录和主动提交的榜单成绩。建议使用游戏昵称。'}
                </p>
                <button className="primary">保存</button>
              </form>
            )}
            {panel === '玩法说明' && (
              <>
                <p>
                  选择关卡和模式，倒数结束后用中文输入。拼音选词后再按 Enter
                  提交，标点、空格和英文大小写不影响匹配。
                </p>
                {modes.map((m, i) => (
                  <p key={m}>
                    <b>{m}</b>　{tips[i]}。
                  </p>
                ))}
                <p>
                  节拍条两侧的光标在中央重合时按回车，前后 95 毫秒内获得
                  PERFECT。越快回应、连续命中越多，得分越高。遇到「完美无视」或「给对方空间」按
                  Tab。
                </p>
                <p>
                  内置关卡可单独选择激烈程度。每关每档 {poolSize}{' '}
                  条内置语谱，四种模式共享本机出题进度，整轮用完再循环。自制话谱按作者顺序播放。Esc
                  可暂停，暂停后仅记本机成绩。
                </p>
              </>
            )}
            {panel === '排行榜' && <Board {...{ chart, mode, level }} />}
            {panel === '话谱工坊' && (
              <Workshop
                select={(c) => {
                  setCustom(c)
                  show(null)
                }}
              />
            )}
          </div>
        </dialog>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
