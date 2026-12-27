import { useState } from 'react'
import { ImageDown } from 'lucide-react'
import { fmt, type Run } from './store'

// Render only the public score line. Never copy the user's name, chat or typed responses.
async function card(run: Run, title: string, mode: string, rank: string, accuracy: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 720
  const g = canvas.getContext('2d')!
  const hero = new Image()
  hero.src = '/art/arena.webp'
  const font = '"Barlow Condensed", sans-serif'
  await Promise.all([
    hero.decode(),
    document.fonts.load('italic 900 130px ' + font),
    document.fonts.load('italic 800 40px ' + font),
  ])
  g.fillStyle = '#101016'
  g.fillRect(0, 0, 1280, 720)
  g.drawImage(hero, -220, 0, 1689, 720)
  const shade = g.createLinearGradient(10, 0, 990, 0)
  shade.addColorStop(0, '#07070bf5')
  shade.addColorStop(0.52, '#0b0b10eb')
  shade.addColorStop(1, '#0b0b1000')
  g.fillStyle = shade
  g.fillRect(0, 0, 1280, 720)
  const orange = '#ff622d',
    white = '#fffaf5'
  function text(value: string, x: number, y: number, style: string, color: string, max = 1140) {
    g.font = style
    g.fillStyle = color
    g.fillText(value, x, y, max)
  }
  const heavy = (size: number) => 'italic 900 ' + size + 'px ' + font
  text('TYPE', 68, 88, heavy(55), white)
  text('PARRY', 180, 88, heavy(55), orange)
  text('键招拆招', 350, 85, '900 italic 32px sans-serif', white)
  text(title, 68, 191, '900 44px sans-serif', white, 640)
  text(mode, 70, 244, 'bold 25px sans-serif', '#eae4e3', 620)
  text('S C O R E', 70, 335, heavy(31), orange)
  text(fmt(run.stats.score), 56, 478, heavy(172), white, 650)
  g.fillStyle = '#0a090ffa'
  g.fillRect(0, 554, 1280, 166)
  g.fillStyle = orange
  g.fillRect(0, 550, 1280, 4)
  g.beginPath()
  g.moveTo(1010, 550)
  g.lineTo(1280, 550)
  g.lineTo(1280, 720)
  g.lineTo(945, 720)
  g.fill()
  const metrics = [
    ['MAX COMBO', run.stats.best],
    ['PERFECT', run.stats.perfect],
    ['ACCURACY', Math.round(accuracy * 100) + '%'],
    ['MISS', run.stats.miss],
  ] as const
  metrics.forEach(([name, value], i) => {
    text(name, 72 + i * 236, 610, heavy(26), i ? '#c7c6cd' : orange)
    text(String(value), 68 + i * 236, 688, heavy(80), white, 205)
  })
  text('RANK', 1020, 648, heavy(28), '#18161a')
  text(rank, 1106, 694, heavy(156), '#121115', 136)
  if (accuracy === 1) text('FULL COMBO', 69, 522, heavy(29), '#ffe195')
  const url = canvas.toDataURL('image/png')
  const a = document.createElement('a')
  a.href = url
  a.download = 'type-parry-' + run.stats.score + '.png'
  a.click()
}

export function Scorecard({
  run,
  title,
  mode,
  rank,
  accuracy,
}: {
  run: Run
  title: string
  mode: string
  rank: string
  accuracy: number
}) {
  const [status, set] = useState('')
  return (
    <button
      className="link"
      onClick={async () => {
        set('生成中…')
        try {
          await card(run, title, mode, rank, accuracy)
          set('再次保存战绩图')
        } catch {
          set('生成失败，点此重试')
        }
      }}
      disabled={status === '生成中…'}
    >
      <ImageDown size={17} />
      {status || '保存战绩图'}
    </button>
  )
}
