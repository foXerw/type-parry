import { useEffect, useRef, useState } from 'react'
import { Check, ChevronsRight, Download, SkipForward, Target } from 'lucide-react'
import { clock, play, sound, unlock } from './audio'
import { clean, beat, onBeat } from './rules'
import { stages } from './charts'
import { portable } from './store'

export function Intro({ start, close }: { start: () => void; close: () => void }) {
  const [step, next] = useState(0)
  const [tip, hint] = useState('')
  const [value, type] = useState('')
  const [phase, move] = useState(0)
  const base = useRef(0)
  const button = useRef<HTMLButtonElement>(null)
  const ime = useRef(false)
  const stepMs = beat(stages[0])
  const track = useRef<ReturnType<typeof play>>(undefined)
  useEffect(() => {
    if (step === 0) return
    button.current?.focus()
    if (step !== 1) return
    base.current = clock()
    const audio = play(stages[0].bpm, 0, 0, () => 0, Infinity)
    track.current = audio
    let frame = 0
    function loop() {
      move(((clock() - base.current) / stepMs) % 1)
      frame = requestAnimationFrame(loop)
    }
    function hide() {
      if (document.hidden) close()
    }
    loop()
    document.addEventListener('visibilitychange', hide)
    return () => {
      audio?.stop()
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [step, stepMs])
  function advance() {
    hint('')
    sound('select')
    next(step + 1)
  }
  function hit() {
    const elapsed = clock() - base.current
    if (onBeat(elapsed, stepMs)) {
      advance()
      return
    }
    const diff = Math.round(elapsed - Math.round(elapsed / stepMs) * stepMs)
    hint((diff > 0 ? '晚了 ' : '提前 ') + Math.abs(diff) + ' 毫秒，再试一下。')
    track.current?.kit.key(clock() / 1000)
  }
  return (
    <div className="learn">
      <div className="progress">
        {['回应', '踩拍', '无视'].map((title, i) => (
          <b key={title} className={step >= i ? 'on' : ''}>
            {i < step ? <Check size={15} /> : '0' + (i + 1)} {title}
          </b>
        ))}
      </div>
      {step === 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (ime.current) return
            if (clean(value) !== '我来守塔') return hint('照着橙色句子输入，标点和空格可以省略。')
            unlock()
            advance()
          }}
        >
          <h3>谁能回来守一下？</h3>
          <p>试着输入下面的回应。用拼音时，选好汉字后再按回车。</p>
          <strong>我来守塔</strong>
          <div className="entry">
            <input
              aria-label="练习回应"
              placeholder="在这里打字"
              autoComplete="off"
              maxLength={40}
              value={value}
              onChange={(e) => {
                type(e.target.value)
                hint('')
              }}
              onCompositionStart={() => (ime.current = true)}
              onCompositionEnd={() => (ime.current = false)}
            />
            <button type="submit">反击</button>
          </div>
        </form>
      ) : step === 1 ? (
        <>
          <h3>跟着鼓点按回车</h3>
          <p>两侧光标在菱形处重合时，按回车或点「踩拍」。前后 95 毫秒都算 PERFECT。</p>
          <div className="lane">
            <div style={{ left: phase * 50 + '%' }} />
            <div style={{ right: phase * 50 + '%' }} />
            <i
              style={{ background: onBeat(phase * stepMs, stepMs) ? 'var(--o)' : 'transparent' }}
            />
          </div>
          <button ref={button} className="primary" onClick={hit}>
            <Target />
            踩拍
          </button>
          <button className="skip-beat" onClick={advance}>
            跳过练习
          </button>
        </>
      ) : step === 2 ? (
        <>
          <h3>急了？再回一句试试！</h3>
          <p>
            遇到纯挑衅，可以把时间留给下一题。看到「完美无视」，按 Tab
            或点下面的按钮，也能续上连击。
          </p>
          <button
            ref={button}
            className="primary"
            onClick={advance}
            onKeyDown={(e) => {
              if (e.key === 'Tab' && !e.shiftKey) {
                e.preventDefault()
                advance()
              }
            }}
          >
            <SkipForward />
            无视 <kbd>TAB</kbd>
          </button>
        </>
      ) : (
        <>
          <h3>准备好了！</h3>
          <p>
            第一局推荐「轻松对线」，每题多给 60%
            时间。想慢慢练，也可以回大厅选不限时的「键盘训练」。
          </p>
          <button ref={button} className="primary" onClick={start}>
            开始轻松对线
            <ChevronsRight />
          </button>
          <button className="skip-beat" onClick={close}>
            回大厅
          </button>
        </>
      )}
      <p role="status">{tip}</p>
    </div>
  )
}

export function About() {
  return (
    <>
      <h3>键招拆招　·　TYPE PARRY</h3>
      <p>免费游玩，无需注册。对话为虚构练习场景。高档位包含言语攻击，随时可以按 Esc 暂停或退出。</p>
      {!portable && (
        <a className="portable-link" href="/type-parry.html" download="type-parry.html">
          <Download size={17} />
          下载离线版
        </a>
      )}
      <p>
        {portable
          ? '当前是离线版。所有功能都在本机运行，支持本机榜和 JSON 话谱导入导出。'
          : '下载后用桌面浏览器打开 HTML 文件即可游玩。离线版有独立的本机进度，不连接本服榜和线上工坊。'}
      </p>
      <h3>数据与隐私</h3>
      <p>
        本机保存昵称、设置、出题进度、榜单和话谱草稿。清除站点数据可能会丢失进度，请先导出重要话谱。
      </p>
      {!portable && (
        <>
          <p>
            内置节奏对线和自由回应开局时发送关卡、档位、模式和题序，用于复核成绩。仅在主动提交时发送昵称、回应和相对时间，游戏数据库只保存榜单信息。昵称及成绩会公开。
          </p>
          <p>
            上传的话谱经审核后公开。请勿上传隐私、侵权内容或针对真实个人的攻击。可以举报线上榜单和话谱，举报只发送内容类型和编号。
          </p>
        </>
      )}
      <p>
        主视觉及场景插图由 AI 生成。标题使用马善政字体，数字使用 Barlow Condensed。
        <a href="/notices.txt" download="notices.txt">
          第三方许可
        </a>
      </p>
    </>
  )
}
