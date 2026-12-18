import { band, prepare } from './music'
import { effects } from './effects'

let ctx: AudioContext | undefined, music: GainNode, fx: GainNode
let menu: ReturnType<typeof effects> | undefined
let fanfare: ReturnType<typeof effects> | undefined
export const settings = {
  music: 46,
  effects: 68,
  keys: true,
  muted: false,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
}
export function mix() {
  if (ctx) {
    music.gain.value = settings.muted ? 0 : settings.music / 100
    fx.gain.value = settings.muted ? 0 : settings.effects / 100
  }
}
export function unlock() {
  if (!window.AudioContext) return
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    music = ctx.createGain()
    fx = ctx.createGain()
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -9
    compressor.knee.value = 6
    compressor.ratio.value = 10
    compressor.attack.value = 0.002
    compressor.release.value = 0.12
    prepare(ctx)
    music.connect(compressor)
    fx.connect(compressor)
    const headroom = ctx.createGain()
    headroom.gain.value = 0.82
    compressor.connect(headroom).connect(ctx.destination)
    menu = effects(ctx, fx, 0, 120)
    mix()
  }
  void ctx.resume()
}
export function sound(name: 'select' | 'key') {
  if (ctx) menu?.[name](ctx.currentTime)
}
export function finishSound(stage: number, bpm: number, full: boolean) {
  if (!ctx) return
  fanfare?.stop()
  fanfare = effects(ctx, fx, stage, bpm)
  fanfare.finish(ctx.currentTime, full)
}

export const demos = ['敲键', '无视', 'MISS', 'GREAT', 'PERFECT', '100 连击'] as const
export function preview(stage: number, bpm: number, demo: (typeof demos)[number]) {
  if (!ctx) return
  const kit = effects(ctx, fx, stage, bpm)
  const t = ctx.currentTime
  if (demo === '敲键') {
    for (let i = 0; i < 5; i++) kit.key(t + i * 0.082, 30)
    kit.ready(t + 0.34)
  } else {
    const grade = demo === 'MISS' ? 'miss' : demo === 'GREAT' ? 'great' : 'perfect'
    const [before, after] = demo === '100 连击' ? [96, 103] : demo === 'MISS' ? [32, 0] : [0, 6]
    kit.judge(t, grade, demo === '无视' ? 'ignore' : 'reply', before, after)
  }
  return kit.stop
}
export const clock = () => (ctx ? ctx.currentTime * 1000 : performance.now())
export function play(
  bpm: number,
  stage: number,
  elapsed: number,
  combo: () => number,
  durationMs: number,
) {
  if (!ctx) return
  fanfare?.stop()
  const bus = ctx.createGain()
  bus.connect(music)
  const kit = effects(ctx, fx, stage, bpm, bus)
  const song = band(ctx, bus, bpm, stage, durationMs)
  // Schedule sixteenth notes against the audio clock, independently of rendering.
  const unit = 15 / bpm,
    start = ctx.currentTime - elapsed / 1000
  let i = Math.ceil(elapsed / 1000 / unit)
  function tick() {
    if (!ctx) return
    const now = ctx.currentTime
    i = Math.max(i, Math.ceil((now - start - 0.015) / unit))
    for (; start + i * unit < now + 0.12; i++) {
      const t = start + i * unit
      if (i < 0) {
        if (i % 4 === 0) kit.count(t, -i / 4)
        continue
      }
      song.step(i, t, combo())
    }
  }
  tick()
  const timer = setInterval(tick, 25)
  return {
    kit,
    stop: () => {
      clearInterval(timer)
      song.stop()
      bus.disconnect()
      kit.stop()
    },
  }
}
