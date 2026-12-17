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
    music.connect(compressor)
    fx.connect(compressor)
    compressor.connect(ctx.destination)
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
  notes.forEach((a, i) => tone(fx, t + i * 0.052, 392 * 2 ** (a / 12), 0.35, 0.17, 'triangle'))
}
export const clock = () => (ctx ? ctx.currentTime * 1000 : performance.now())
export function play(bpm: number, stage: number, elapsed: number, combo: () => number) {
  if (!ctx) return () => {}
  const bus = ctx.createGain()
  bus.connect(music)
  const unit = 15 / bpm,
    start = ctx.currentTime - elapsed / 1000
  let i = Math.ceil(elapsed / 1000 / unit)
  function tick() {
    if (!ctx) return
    const now = ctx.currentTime
    i = Math.max(i, Math.floor((now - start) / unit))
    for (; start + i * unit < now + 0.12; i++) {
      const t = start + i * unit
      if (i < 0) {
        if (i % 4 === 0) tone(bus, t, 880, 0.12, 0.32, 'triangle')
        continue
      }
      const bar = Math.floor(i / 16),
        p = i % 16,
        heat = combo()
      const root = [55, 61.735, 73.416][stage] * 2 ** ([0, -4, 3, -2, 0, -4, 3, 5][bar % 8] / 12)
      if (p % 4 === 0) tone(bus, t, 178, 0.24, 0.84, 'sine', 37)
      if (p === 4 || p === 12) {
        hat(bus, t, 0.38, 0.18, 1350)
        tone(bus, t, 175, 0.14, 0.29, 'triangle', 112)
      }
      if (p % 2 === 0 || heat >= 50)
        hat(bus, t, p % 4 === 2 ? 0.23 : 0.08, p % 4 === 2 ? 0.098 : 0.045)
      if ([0, 2, 6, 7, 10, 14].includes(p))
        tone(bus, t, root * (p === 7 ? 2 : 1), 0.26, 0.28, 'triangle')
      const arp = [0, 7, 12, 15, 19, 15, 12, 7][(i >> 1) % 8]
      if (p % 2 === 0) tone(bus, t, root * 4 * 2 ** (arp / 12), 0.29, 0.072, 'triangle')
      if (heat >= 12 && p % 4 === 2) tone(bus, t, root * 2, 0.18, 0.066, 'sawtooth')
      if (heat >= 30 && [0, 3, 6, 10, 12].includes(p))
        tone(bus, t, root * 8 * 2 ** ([7, 0, 5, 3][bar % 4] / 12), 0.34, 0.088, 'triangle')
    }
  }
  tick()
  const timer = setInterval(tick, 25)
  return () => {
    clearInterval(timer)
    bus.disconnect()
  }
}
