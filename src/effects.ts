import { foley } from './foley.ts'
import { tracks } from './score.ts'
import type { Grade, Turn } from './rules.ts'

// Award the highest threshold crossed by a single reply, including multi-character commits.
export function milestone(previous: number, combo: number) {
  for (const n of [Math.floor(combo / 50) * 50, 30, 12]) {
    if (n > previous && combo >= n) return n
  }
  return 0
}

export function effects(
  ctx: BaseAudioContext,
  output: GainNode,
  stage: number,
  bpm: number,
  backing?: GainNode,
) {
  const kit = foley(ctx)
  const bus = ctx.createGain()
  bus.connect(output)
  const beat = 60 / bpm
  const root = 2 ** ((tracks[stage].tonic + 36 - 69) / 12)
  // Heavy metal for the arena, glass for the comments, a fast double cut at the office.
  const edgeRate = [0.85, 1.28, 1.06][stage]
  function hit(id: keyof typeof kit, t: number, volume: number, rate = 1, pan = 0) {
    const source = ctx.createBufferSource(),
      gain = ctx.createGain()
    source.buffer = kit[id]
    source.playbackRate.value = rate
    gain.gain.value = volume
    source.connect(gain)
    if (pan) {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = pan
      gain.connect(stereo).connect(bus)
    } else gain.connect(bus)
    source.start(t)
  }
  function note(t: number, semitones: number, volume: number, pan = 0) {
    hit('bell', t, volume, root * 2 ** (semitones / 12), pan)
  }
  function sweep(
    t: number,
    length: number,
    from: number,
    to: number,
    volume: number,
    direction: number,
  ) {
    const noise = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter()
    const env = ctx.createGain(),
      stereo = ctx.createStereoPanner()
    noise.buffer = kit.wind
    filter.type = 'bandpass'
    filter.Q.value = 1.1
    filter.frequency.setValueAtTime(from, t)
    filter.frequency.exponentialRampToValueAtTime(to, t + length)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(volume, t + length * 0.24)
    env.gain.exponentialRampToValueAtTime(volume * 0.22, t + length * 0.68)
    env.gain.linearRampToValueAtTime(0, t + length)
    stereo.pan.setValueAtTime(-direction * 0.72, t)
    stereo.pan.linearRampToValueAtTime(direction * 0.72, t + length * 0.56)
    noise.connect(filter).connect(env).connect(stereo).connect(bus)
    noise.start(t)
    noise.stop(t + length)
  }

  let taps = 0,
    lastKey = -1
  function key(t: number, combo = 0, erase = false) {
    // A physical keystroke, a composition update and an input event can describe one press.
    if (t - lastKey < 0.026) return
    lastKey = t
    const pitch = [1, 0.94, 1.05, 0.98, 1.09, 0.96, 1.02][taps++ % 7]
    const heat = combo >= 50 ? 3 : combo >= 30 ? 2 : combo >= 12 ? 1 : 0
    hit('key', t, erase ? 0.255 : 0.43, erase ? 0.71 : pitch + heat * 0.035)
    if (heat && !erase)
      note(t, [0, 3, 7, 10, 12, 10, 7, 3][taps % 8], 0.017 + heat * 0.014, taps % 2 ? -0.25 : 0.25)
  }
  function ready(t: number) {
    note(t, 7, 0.1, -0.15)
    note(t + 0.036, 12, 0.11, 0.15)
  }
  function reward(t: number, n: number) {
    const hundred = n % 100 === 0
    const notes = hundred
      ? [0, 7, 12, 15, 19, 24]
      : n >= 50
        ? [3, 7, 10, 15, 19]
        : n === 30
          ? [7, 10, 15]
          : [7, 12]
    const spacing = beat / (notes.length > 4 ? 6 : 4)
    notes.forEach((pitch, i) =>
      note(t + spacing * (i + 1), pitch, n >= 50 ? 0.35 : 0.28, i % 2 ? -0.45 : 0.45),
    )
    if (n >= 50) {
      sweep(t + 0.02, 0.36, 530, 8300, 0.35, -1)
      hit('body', t + spacing * notes.length, hundred ? 0.54 : 0.33, 1.28)
    }
    if (hundred) {
      hit('steel', t + beat, 0.37, edgeRate * 1.18)
      hit('blade', t + beat, 0.28, edgeRate * 1.12, -0.4)
      note(t + beat, 0, 0.3, 0.3)
      note(t + beat, 12, 0.32)
      note(t + beat * 1.25, 19, 0.15, -0.6)
    }
  }
  function judge(t: number, grade: Grade, action: Turn['action'], previous: number, combo: number) {
    // Give each impact a brief opening without changing the volume setting or the clock.
    if (backing && output.gain.value > 0) {
      const g = backing.gain
      g.cancelScheduledValues(t)
      g.setTargetAtTime(grade === 'perfect' ? 0.63 : 0.77, t, 0.006)
      g.setTargetAtTime(1, t + 0.073, 0.059)
    }
    if (grade === 'miss') {
      hit('glitch', t, 0.58)
      hit('key', t, 0.41, 0.54)
      if (previous >= 12) {
        hit('steel', t, 0.23, 0.55)
        sweep(t, 0.3, 3900, 250, 0.46, -1)
      }
      return
    }
    const perfect = grade === 'perfect',
      bonus = milestone(previous, combo)
    const direction = combo % 2 ? 1 : -1
    if (action === 'ignore') {
      sweep(t, 0.3, 4900, 410, 0.64, direction)
      note(t, 12, 0.25, -0.48)
      note(t + beat / 5, 7, 0.24, 0.48)
      if (perfect) note(t + beat / 3, 19, 0.17, 0.56)
    } else {
      hit('body', t, perfect ? 0.8 : 0.61, perfect ? 0.94 : 1.34)
      hit('steel', t, perfect ? 0.54 : 0.13, edgeRate * (perfect ? 1 : 0.76))
      if (perfect) {
        sweep(t, 0.245, 5200, 280, 0.54, direction)
        hit('blade', t + 0.023, 0.32, edgeRate, direction * 0.37)
        hit('blade', t + 0.09, 0.135, edgeRate * 0.99, direction * -0.68)
        if (stage === 2) hit('steel', t + beat / 6, 0.29, 1.39, -0.5 * direction)
        if (stage === 1) note(t + beat / 3, 19, 0.145, -0.48 * direction)
        note(t + 0.014, 12, 0.28, 0.27 * direction)
        if (!bonus) note(t + beat / 4, combo >= 30 ? 19 : 15, 0.2, -0.41 * direction)
      } else {
        hit('key', t + 0.014, 0.53, 0.83)
        note(t + 0.014, 3, 0.28)
      }
    }
    if (bonus) reward(t, bonus)
  }
  function finish(t: number, full: boolean) {
    hit('body', t, 0.64)
    sweep(t, 0.44, 450, 6500, 0.52, 1)
    const step = Math.min(0.12, beat / 4)
    const notes = full ? [0, 3, 7, 12, 15, 19, 24] : [0, 7, 3, 12]
    notes.forEach((pitch, i) => note(t + step * i, pitch, 0.26, i % 2 ? 0.4 : -0.4))
    const end = t + step * (notes.length + 1)
    hit('body', end, 0.58, 0.83)
    hit('steel', end, 0.32, edgeRate)
    hit('blade', end + 0.01, 0.26, edgeRate)
    for (const n of [0, 7, 12]) note(end, n, 0.21)
  }
  function count(t: number, remaining: number) {
    hit('key', t, 0.43, 1.22)
    note(t, remaining === 1 ? 19 : 7, 0.36)
    if (remaining === 1) sweep(t, Math.min(0.45, beat), 640, 5500, 0.28, 1)
  }
  function select(t: number) {
    hit('key', t, 0.28, 1.24)
    note(t, 7, 0.16)
  }
  return { key, ready, judge, count, select, finish, stop: () => bus.disconnect() }
}
