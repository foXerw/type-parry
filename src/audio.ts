import { band, prepare } from './music'
import { tracks } from './score'

let rewardRoot = 392
// Schedule sixteenth notes against the audio clock, independently of rendering.
let ctx: AudioContext | undefined, music: GainNode, fx: GainNode, noise: AudioBuffer
export const settings = {
  music: 46,
  effects: 68,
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
    ctx = new AudioContext()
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
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    mix()
  }
  void ctx.resume()
}
function tone(
  bus: GainNode,
  t: number,
  hz: number,
  duration: number,
  v: number,
  type: OscillatorType = 'sine',
  end = hz,
) {
  if (!ctx) return
  const o = ctx.createOscillator(),
    env = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(hz, t)
  o.frequency.exponentialRampToValueAtTime(end, t + duration)
  env.gain.setValueAtTime(0.0001, t)
  env.gain.exponentialRampToValueAtTime(v, t + 0.005)
  env.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  o.connect(env).connect(bus)
  o.start(t)
  o.stop(t + duration)
}
function hat(bus: GainNode, t: number, v: number, len: number, freq = 6800) {
  if (!ctx) return
  const src = ctx.createBufferSource(),
    env = ctx.createGain(),
    filter = ctx.createBiquadFilter()
  filter.type = 'highpass'
  filter.frequency.value = freq
  src.buffer = noise
  env.gain.setValueAtTime(v, t)
  env.gain.exponentialRampToValueAtTime(0.0001, t + len)
  src.connect(filter).connect(env).connect(bus)
  src.start(t)
  src.stop(t + len)
}
export function sound(name: string, n = 0) {
  if (!ctx) return
  const t = ctx.currentTime
  if (name === 'key') {
    hat(fx, t, 0.24, 0.048, 2400)
    tone(fx, t, 530 + (n % 5) * 75, 0.07, 0.11, 'triangle', 290)
    return
  }
  if (name === 'miss') {
    tone(fx, t, 150, 0.32, 0.22, 'sawtooth', 35)
    return
  }
  if (name === 'select' || name === 'count') {
    tone(fx, t, name === 'count' ? 880 : 550, 0.13, 0.18, 'triangle', 730)
    return
  }
  hat(fx, t, 0.38, 0.19, 1700)
  tone(fx, t, 240, 0.22, 0.55, 'sine', 42)
  const notes =
    name === 'end' ? [0, 4, 7, 12, 16, 19] : name === 'perfect' ? [0, 7, 12, 16] : [0, 7]
  notes.forEach((a, i) =>
    tone(fx, t + i * 0.052, rewardRoot * 2 ** (a / 12), 0.35, 0.17, 'triangle'),
  )
}
export const clock = () => (ctx ? ctx.currentTime * 1000 : performance.now())
export function play(
  bpm: number,
  stage: number,
  elapsed: number,
  combo: () => number,
  durationMs: number,
) {
  if (!ctx) return () => {}
  const bus = ctx.createGain()
  bus.connect(music)
  // Resolve the hit jingle to the relative major of the battle track.
  rewardRoot = 440 * 2 ** ((tracks[stage].tonic + 39 - 69) / 12)
  const song = band(ctx, bus, bpm, stage, durationMs)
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
        if (i % 4 === 0) tone(bus, t, 880, 0.12, 0.32, 'triangle')
        continue
      }
      song.step(i, t, combo())
    }
  }
  tick()
  const timer = setInterval(tick, 25)
  return () => {
    clearInterval(timer)
    song.stop()
    bus.disconnect()
  }
}
