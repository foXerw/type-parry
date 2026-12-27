import { label, levels, standard, explain, type Level } from './dialogue/levels'
import { useEffect, useState } from 'react'
import {
  Download,
  Upload,
  Plus,
  Trash2,
  Play,
  Trophy,
  RotateCcw,
  House,
  CloudUpload,
  Copy,
  ArrowUp,
  ArrowDown,
  Flag,
  TrendingUp,
} from 'lucide-react'
import { type Chart, stages, type Cue } from './charts'
import { portable, api, get, put, fmt, boardKey, type Run, type RecordRow } from './store'
import { beat, modes, validate, judge, initial, cueAt, type Mode } from './rules'
import './panels.css'
import { Scorecard } from './Scorecard'
type Config = { chart: Chart; mode: Mode; level: Level }
function Report({ id, kind }: { id: string; kind: 'rank' | 'chart' }) {
  const [state, set] = useState('')
  return (
    <button
      className="report"
      title="举报"
      disabled={state === '已举报' || state === '发送中'}
      onClick={async () => {
        if (!confirm('将这条内容提交给管理员复核？只会发送内容类型和编号。')) return
        set('发送中')
        try {
          await api('report', { kind, id })
          set('已举报')
        } catch {
          set('重试')
        }
      }}
    >
      <Flag size={14} />
      {state}
    </button>
  )
}
export function Results({
  run,
  level,
  chart,
  mode,
  start,
  exit,
  board,
}: Config & { run: Run; start: () => void; exit: () => void; board: () => void }) {
  const { stats: s } = run
  const [state, set] = useState('')
  const correct = s.great + s.perfect
  const acc = correct / Math.max(1, s.count + run.retries)
  const rank = !s.count
    ? '—'
    : acc === 1 && s.perfect >= correct * 0.8
      ? 'S'
      : acc >= 0.9
        ? 'A'
        : acc >= 0.75
          ? 'B'
          : acc >= 0.6
            ? 'C'
            : 'D'
  async function submit() {
    set('正在复核…')
    try {
      const { held } = await api<{ held: boolean }>('submit', {
        ticket: run.ticket,
        name: run.name,
        turns: run.turns,
      })
      set(held ? '成绩已提交，等待复核' : '成绩已提交')
    } catch (e) {
      set((e as Error).message + '，点此重试')
    }
  }
  let stats = initial()
  return (
    <main className="results">
      <div className="back" style={{ backgroundPosition: chart.art * 50 + '% center' }} />
      <div className="summary">
        <div className="kicker">
          RESULT　//　{chart.title}　·　{modes[mode]}
          {stages.includes(chart) && '　·　' + label(level)}
        </div>
        <div className="row">
          <div className="resultScore">
            <small>最终得分</small>
            {fmt(s.score)}
          </div>
          <i />
          <em className="rank">{rank}</em>
        </div>
        <div className="metrics">
          {[
            ['最高连击', s.best],
            ['字 / 分钟', Math.round((s.chars * 60000) / Math.max(1, run.elapsed))],
            ['PERFECT', s.perfect],
            ['GREAT', s.great],
            ['MISS', s.miss],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              {v}
            </div>
          ))}
        </div>
        <p>
          提交命中率　{Math.round(100 * acc)}%{'　'}
          {mode === 2 ? '重试 ' + run.retries + ' 次' : '完成 ' + s.count + ' 回合'}
          {s.count > 0 && acc === 1 ? '　·　FULL COMBO' : ''}
        </p>
        <div className="card-actions">
          {run.saved === false ? (
            <span>存储不可用，成绩仅本页有效</span>
          ) : s.score > (run.previousBest ?? 0) ? (
            <span className="record">
              <TrendingUp size={16} />
              {run.previousBest
                ? '本机新纪录　+' + fmt(s.score - run.previousBest)
                : '本机首个得分'}
            </span>
          ) : (
            <span>本机最高　{fmt(run.previousBest ?? 0)}</span>
          )}
          <Scorecard
            run={run}
            title={stages.includes(chart) ? chart.title : '自制话谱'}
            mode={
              modes[mode] +
              (stages.includes(chart) ? '　/　' + label(level) : '') +
              '　/　' +
              (mode === 2 ? '不限时' : chart.seconds + ' 秒')
            }
            rank={rank}
            accuracy={acc}
          />
        </div>
        <details>
          <summary>
            逐题复盘{stages.includes(chart) && '与沟通技巧'}　{correct} / {s.count} 命中
          </summary>
          {run.turns.map((turn, i) => {
            const c = cueAt(run.chart, stats),
              r = judge(run.chart, mode, stats, turn)
            stats = r.stats
            const delta = Math.round(turn.ms - Math.round(turn.ms / beat(chart)) * beat(chart))
            return (
              <div className="review" key={i}>
                <b>
                  {r.grade.toUpperCase()}　+{r.points}
                </b>{' '}
                {c.text}
                <p>
                  你的回应　{turn.action === 'ignore' ? '跳过' : turn.value || '未回应'}　
                  {r.why ||
                    (mode !== 2 ? (delta > 0 ? '晚了 ' : '提前 ') + Math.abs(delta) + ' ms' : '')}
                </p>
                {(r.why || mode === 1) && (
                  <p>
                    示范　
                    {c.ignore
                      ? c.skill === '给对方空间'
                        ? '按 Tab 给对话留白'
                        : '按 Tab 无视'
                      : c.reply}
                  </p>
                )}
                {stages.includes(chart) && (
                  <aside className="mentor">
                    <b>{c.skill}</b>　{explain(c.skill)}
                  </aside>
                )}
              </div>
            )
          })}
        </details>
        {run.ticket && s.score > 0 ? (
          <>
            <p>
              提交到本服会发送昵称、逐题回应与时间，榜单公开昵称和成绩。请在开局后 15 分钟内提交。
            </p>
            <button
              className="link"
              disabled={state === '正在复核…' || state.startsWith('成绩已提交')}
              onClick={submit}
            >
              <CloudUpload />
              {state || '提交本服成绩'}
            </button>
          </>
        ) : (
          <p>
            {portable
              ? '离线版只记录本机成绩。'
              : '内置节奏对线和自由回应全程不暂停且有得分时，可在联网状态下提交。'}
          </p>
        )}
        <div className="row resultButtons">
          <button className="primary" onClick={start}>
            <RotateCcw />
            再来一局
          </button>
          <button onClick={board}>
            <Trophy />
            排行榜
          </button>
          <button onClick={exit}>
            <House />
            大厅
          </button>
        </div>
      </div>
    </main>
  )
}
export function Board({ chart, mode, level }: Config) {
  const [filter, change] = useState(level)
  const [c, set] = useState(chart),
    [m, pick] = useState(mode),
    [online, toggle] = useState(false)
  const [rows, load] = useState<RecordRow[]>([]),
    [notice, note] = useState('')
  const stage = stages.indexOf(c)
  const tier = stage < 0 ? standard : filter
  useEffect(() => {
    let live = true
    load([])
    note('')
    if (!online) {
      load(get(boardKey(c, m, tier), []))
      return
    }
    note('读取中…')
    api<RecordRow[]>('board?stage=' + stage + '&mode=' + m + '&level=' + tier)
      .then((r) => {
        if (live) {
          load(r)
          note('')
        }
      })
      .catch(() => {
        if (live) note('无法连接服务器，可切换到本机榜')
      })
    return () => {
      live = false
    }
  }, [c, m, online, tier])
  return (
    <>
      <div className="row tabs">
        <button className={!online ? 'on' : ''} onClick={() => toggle(false)}>
          本机
        </button>
        {!portable && (
          <button
            className={online ? 'on' : ''}
            disabled={stage < 0 || m >= 2}
            onClick={() => toggle(true)}
          >
            本服
          </button>
        )}
      </div>
      <div className="row">
        <select
          aria-label="关卡"
          value={stage}
          onChange={(e) => {
            set(stages[+e.target.value] ?? chart)
            toggle(false)
          }}
        >
          {stages.map((st, i) => (
            <option value={i} key={i}>
              {st.title}
            </option>
          ))}
          {!stages.includes(chart) && <option value="-1">{chart.title}</option>}
        </select>
        <select
          aria-label="模式"
          value={m}
          onChange={(e) => {
            pick(+e.target.value as Mode)
            toggle(false)
          }}
        >
          {modes.map((v, i) => (
            <option value={i} key={v}>
              {v}
            </option>
          ))}
        </select>
        {stage >= 0 && (
          <select
            aria-label="激烈程度"
            value={filter}
            onChange={(e) => change(Number(e.target.value) as Level)}
          >
            {levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>玩家</th>
            <th>分数</th>
            <th>连击</th>
            {online && <th>反馈</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? i}>
              <td>{i + 1}</td>
              <td>{r.name}</td>
              <td>{fmt(r.score)}</td>
              <td>{r.best}</td>
              {online && <td>{r.id && <Report id={r.id} kind="rank" />}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>{notice || '暂无成绩，来拿首个纪录吧！'}</p>}
      <p>
        按关卡、模式和激烈程度分别保留前 30 条。
        {portable
          ? '离线版仅支持本机榜。'
          : '轻松模式、训练和自制话谱仅参与本机榜。本服榜为娱乐排名，昵称不代表身份。'}
      </p>
    </>
  )
}
const split = (s: string) => s.split('/').map((x) => x.trim())
function blank(): Cue {
  return { text: '', reply: '', skill: '', groups: [['']] }
}
export function Workshop({ select }: { select: (c: Chart) => void }) {
  const [draft, edit] = useState<Chart>(() =>
    get('draft', { ...stages[0], title: '我的话谱', cues: stages[0].cues.slice(0, 2) }),
  )
  const [pos, go] = useState(0),
    [notice, note] = useState(''),
    [tab, open] = useState(0)
  const [list, load] = useState<{ chart: Chart; id: string }[]>([])
  const q = draft.cues[pos]
  function change(c: Partial<Chart>) {
    edit({ ...draft, ...c })
    note('')
  }
  function update(c: Partial<Cue>) {
    change({ cues: draft.cues.map((v, i) => (i === pos ? { ...v, ...c } : v)) })
  }
  function move(delta: number) {
    const arr = draft.cues.slice()
    arr.splice(pos, 1)
    arr.splice(pos + delta, 0, q)
    change({ cues: arr })
    go(pos + delta)
  }
  useEffect(() => {
    if (!put('draft', draft)) note('本机未能保存草稿，请及时导出 JSON。')
  }, [draft])
  useEffect(() => {
    if (!tab) return
    let live = true
    note('正在读取…')
    api<typeof list>('charts')
      .then((l) => {
        if (live) {
          load(l)
          note(l.length ? '' : '暂无上传的话谱')
        }
      })
      .catch(() => {
        if (live) note('无法连接服务器')
      })
    return () => {
      live = false
    }
  }, [tab])
  async function action(task: string) {
    let c: Chart
    try {
      c = validate(draft)
    } catch (e) {
      note((e as Error).message)
      return
    }
    if (task === 'test') return select(c)
    if (task === 'export') {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(c, null, 2)], { type: 'application/json' }),
      )
      a.download = c.title + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      note('已导出 JSON')
      return
    }
    if (
      !confirm(
        '将整张话谱发到本服审核？审核通过后，其他玩家可以查看、复制和游玩。请勿包含隐私信息。',
      )
    )
      return
    try {
      const { status } = await api<{ status: string }>('charts', c)
      note(
        status === 'published'
          ? '话谱已公开'
          : status === 'hidden'
            ? '这张话谱已下架'
            : '已上传，审核后将在本服话谱展示',
      )
    } catch {
      note('上传失败，请检查网络和话谱大小')
    }
  }
  function replace(c: Chart) {
    if (confirm('用这张话谱替换当前草稿？')) {
      edit(validate(c))
      go(0)
      open(0)
      note('已载入草稿')
    }
  }
  return (
    <>
      <div className="row tabs">
        <button
          className={!tab ? 'on' : ''}
          onClick={() => {
            open(0)
            note('')
          }}
        >
          编辑话谱
        </button>
        {!portable && (
          <button className={tab ? 'on' : ''} onClick={() => open(1)}>
            本服话谱
          </button>
        )}
      </div>
      {tab ? (
        <>
          {list.map(({ id, chart: c }) => (
            <div className="row item" key={id}>
              <b>{c.title}</b>
              <span>
                {c.bpm} BPM · {c.cues.length} 条
              </span>
              <i />
              <button onClick={() => replace(c)}>
                <Copy />
                复制
              </button>
              <button className="link" onClick={() => select(c)}>
                <Play />
                载入
              </button>
              <Report kind="chart" id={id} />
            </div>
          ))}
          <p>显示最近 30 张已审核话谱。载入后可在大厅选择模式并开始对战。</p>
        </>
      ) : (
        <>
          <div className="grid">
            <label>
              标题
              <input
                value={draft.title}
                maxLength={16}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
            <label>
              对手
              <input
                maxLength={12}
                value={draft.author}
                onChange={(e) => change({ author: e.target.value })}
              />
            </label>
            <label>
              场景
              <select value={draft.art} onChange={(e) => change({ art: +e.target.value })}>
                {stages.map((c, i) => (
                  <option key={i} value={i}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            {(['bpm', 'seconds', 'beats'] as const).map((k, i) => (
              <label key={k}>
                {['BPM', '总秒数', '每题拍数'][i]}
                <input
                  type="number"
                  value={draft[k] || ''}
                  onChange={(e) => change({ [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <div className="row item">
            <select aria-label="编辑第几题" value={pos} onChange={(e) => go(+e.target.value)}>
              {draft.cues.map((x, i) => (
                <option key={i} value={i}>
                  #{i + 1}　{x.text.slice(0, 10)}
                </option>
              ))}
            </select>
            <button title="上移" disabled={!pos} onClick={() => move(-1)}>
              <ArrowUp />
            </button>
            <button title="下移" disabled={pos === draft.cues.length - 1} onClick={() => move(1)}>
              <ArrowDown />
            </button>
            <button
              disabled={draft.cues.length >= 48}
              onClick={() => {
                go(draft.cues.length)
                change({ cues: [...draft.cues, blank()] })
              }}
            >
              <Plus />
              新增
            </button>
            <button
              title="删除当前题"
              disabled={draft.cues.length <= 1}
              onClick={() => {
                change({ cues: draft.cues.filter((_, i) => i !== pos) })
                go(Math.max(pos - 1, 0))
              }}
            >
              <Trash2 />
            </button>
            <i />
            <label>
              完美无视
              <input
                type="checkbox"
                checked={!!q.ignore}
                onChange={(e) => update({ ignore: e.target.checked })}
              />
            </label>
          </div>
          <div className="edit">
            <label>
              对方消息
              <input
                value={q.text}
                maxLength={60}
                onChange={(e) => update({ text: e.target.value })}
              />
            </label>
            {!q.ignore && (
              <>
                <label>
                  招式提示
                  <input
                    value={q.skill}
                    maxLength={24}
                    onChange={(e) => update({ skill: e.target.value })}
                  />
                </label>
                <label>
                  回应模板
                  <input
                    value={q.reply}
                    maxLength={36}
                    onChange={(e) => update({ reply: e.target.value })}
                  />
                </label>
                <label>
                  关键词组
                  <input
                    value={q.groups.map((g) => g.join('/')).join(' ')}
                    onChange={(e) => update({ groups: e.target.value.split(' ').map(split) })}
                  />
                </label>
                <label>
                  排除词
                  <input
                    value={q.block?.join('/') ?? ''}
                    onChange={(e) => update({ block: e.target.value ? split(e.target.value) : [] })}
                  />
                </label>
              </>
            )}
          </div>
          <p>
            自由回应按空格分组，每组用 / 分隔任选词。排除词用 /
            分隔。模板总是有效。草稿自动保存，限时模式循环出题。
          </p>
          <div className="row buttons">
            <button className="primary" onClick={() => action('test')}>
              <Play />
              载入大厅
            </button>
            <label className="link">
              <Upload />
              导入
              <input
                type="file"
                hidden
                accept=".json"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  try {
                    if (f.size > 131072) throw Error()
                    replace(validate(JSON.parse(await f.text())))
                  } catch {
                    note('文件格式错误或超过 128 KB')
                  }
                }}
              />
            </label>
            <button onClick={() => action('export')}>
              <Download />
              导出
            </button>
            {!portable && (
              <button onClick={() => action('upload')}>
                <CloudUpload />
                上传本服
              </button>
            )}
          </div>
        </>
      )}
      {notice && (
        <p role="status">
          <b>{notice}</b>
        </p>
      )}
    </>
  )
}
