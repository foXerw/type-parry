import { section, tracks } from './score.ts'

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const tau = Math.PI * 2

// Bake transient-heavy sounds once, not on the input or animation loop.
function drums(ctx: BaseAudioContext) {
  function sample(seconds: number, value: (time: number, air: number, hiss: number) => number) {
    const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      const n = Math.random() * 2 - 1
      data[i] = value(i / ctx.sampleRate, n, (n - last) * 0.7)
      last = n
    }
    return buffer
  }
  return {
    kick: sample(0.42, (t, _, hiss) => {
      // Fast beater transient, then a sliding sub tail with soft saturation.
      const phase = tau * (48 * t + 2.4 * (1 - Math.exp(-80 * t)) + 1.8 * (1 - Math.exp(-19 * t)))
      return (
        Math.tanh(2.4 * Math.sin(phase) * Math.exp(-t * 14) + hiss * Math.exp(-t * 480)) *
        Math.min(1, t * 2100)
      )
    }),
    snare: sample(0.28, (t, n, hiss) => {
      const shell = Math.sin(tau * (186 * t + 1.2 * (1 - Math.exp(-t * 60))))
      const clap = [0, 0.011, 0.023].reduce(
        (v, d) => v + (t >= d ? Math.exp(-(t - d) * 120) : 0),
        0,
      )
      return Math.tanh(
        shell * 1.3 * Math.exp(-t * 26) +
          (0.55 * n + 0.65 * hiss) * (0.85 * Math.exp(-t * 20) + clap * 0.48),
      )
    }),
    hat: sample(0.21, (t, _, hiss) => hiss * Math.exp(-t * 23)),
    wash: sample(1.4, (t, n, hiss) => (hiss + 0.18 * n) * Math.exp(-t * 3.6)),
    sweep: sample(2, (_, n) => n),
  }
}
type Kit = ReturnType<typeof drums>
const kits = new WeakMap<BaseAudioContext, Kit>()
export function prepare(ctx: BaseAudioContext) {
  if (!kits.has(ctx)) kits.set(ctx, drums(ctx))
}

export function band(
  ctx: BaseAudioContext,
  output: AudioNode,
  bpm: number,
  stage: number,
  durationMs: number,
) {
  prepare(ctx)
  const kit = kits.get(ctx)!
  const unit = 15 / bpm,
    bars = Math.ceil(durationMs / (16000 * unit)),
    track = tracks[stage]
  const master = ctx.createGain(),
    harmony = ctx.createGain(),
    lead = ctx.createGain()
  master.connect(output)
  harmony.connect(master)
  lead.connect(harmony)
  // Dotted eighth echoes widen the lead. No feedback loop to leak across restarts.
  for (const [steps, level, pan] of [
    [3, 0.24, -0.67],
    [6, 0.12, 0.67],
  ]) {
    const delay = ctx.createDelay(2),
      send = ctx.createGain(),
      stereo = ctx.createStereoPanner()
    delay.delayTime.value = steps * unit
    send.gain.value = level
    stereo.pan.value = pan
    lead.connect(delay).connect(send).connect(stereo).connect(harmony)
  }

  function hit(sound: keyof Kit, t: number, volume: number, rate = 1) {
    const src = ctx.createBufferSource(),
      v = ctx.createGain()
    src.buffer = kit[sound]
    src.playbackRate.value = rate
    v.gain.value = volume
    src.connect(v).connect(master)
    src.start(t)
  }
  function rise(t: number) {
    const src = ctx.createBufferSource(),
      v = ctx.createGain(),
      f = ctx.createBiquadFilter()
    const end = t + unit * 15.6
    src.buffer = kit.sweep
    src.loop = true
    f.type = 'bandpass'
    f.Q.value = 1.45
    f.frequency.setValueAtTime(410, t)
    f.frequency.exponentialRampToValueAtTime(8300, end)
    v.gain.setValueAtTime(0.01, t)
    v.gain.linearRampToValueAtTime(0.36, end - 0.04)
    v.gain.linearRampToValueAtTime(0, end)
    src.connect(f).connect(v).connect(master)
    src.start(t)
    src.stop(end)
  }
  function note(
    voice: 'bass' | 'lead' | 'stab' | 'arp',
    midi: number,
    t: number,
    len: number,
    volume: number,
    pan = 0,
  ) {
    const env = ctx.createGain(),
      filter = ctx.createBiquadFilter(),
      panner = ctx.createStereoPanner()
    const freq = hz(midi),
      bass = voice === 'bass',
      solo = voice === 'lead'
    const sustain = t + len * unit,
      end = sustain + (bass ? 0.035 : solo ? 0.09 : 0.06)
    const bright = solo ? 4400 : bass ? (stage === 2 ? 1350 : 1160) : 3000
    filter.frequency.setValueAtTime(bright, t)
    filter.frequency.exponentialRampToValueAtTime(bass ? 190 : solo ? 1550 : 750, sustain)
    filter.Q.value = bass ? 2 : 0
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(volume, t + 0.006)
    env.gain.exponentialRampToValueAtTime(volume * (solo ? 0.7 : bass ? 0.78 : 0.23), sustain)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
    panner.pan.value = pan
    filter
      .connect(env)
      .connect(panner)
      .connect(solo ? lead : harmony)
    function osc(wave: OscillatorType, ratio: number, cents: number, gain: number) {
      const o = ctx.createOscillator(),
        level = ctx.createGain()
      o.type = wave
      o.frequency.value = freq * ratio
      o.detune.value = cents
      level.gain.value = gain
      o.connect(level).connect(filter)
      o.start(t)
      o.stop(end)
    }
    if (bass) {
      osc('sine', 1, 0, 0.85)
      osc('sawtooth', 2, 0, 0.52)
      if (stage === 2) osc('sawtooth', 2, 22, 0.38)
      else osc('sawtooth', 2, stage === 0 ? -19 : 14, 0.28)
    } else if (solo) {
      osc('sawtooth', 1, -8, 0.58)
      osc(stage === 2 ? 'square' : 'sawtooth', 1, 8, 0.44)
      osc('triangle', 1, 0, 0.36)
    } else osc(voice === 'arp' ? 'triangle' : 'sawtooth', 1, pan * 12, 1)
  }

  function step(index: number, t: number, combo: number) {
    const bar = Math.floor(index / 16),
      p = index % 16,
      row = bar % 8
    const part = section(bar, bars, combo)
    // Rotate the melody and its underlying harmony together for the second phrase.
    const lineIndex = (row + (bar % 16 >= 8 ? 4 : 0)) % 8
    const { tonic } = track,
      root = track.roots[lineIndex]
    const key = tonic + root
    const third = [0, 5, 7].includes(root) ? 3 : 4
    const chord = [0, third, 7, 12]
    const roll = part.build && p >= 8
    const punch = track.kick.includes(p) || (stage === 2 && bar % 2 === 1 && p === 7)
    if (!p) {
      if (part.build) rise(t)
      if (row === 0 || (part.drop && bar === bars - 8)) hit('wash', t, 0.24)
    }
    if (punch && !roll && (!part.breakbeat || !p)) {
      hit('kick', t, 0.79, stage === 2 ? 1.1 : 1)
      // Duck sustained notes at each kick to keep the pulse clear on small speakers.
      const g = harmony.gain
      g.setValueAtTime(1, t)
      g.linearRampToValueAtTime(0.32, t + 0.005)
      g.linearRampToValueAtTime(1, t + unit * 1.48)
    }
    if (roll) {
      if (p < 15) hit('snare', t, 0.26 + 0.041 * (p - 8), 1 + (p - 8) * 0.07)
      if (p >= 12 && p < 15) hit('snare', t + unit * 0.5, 0.25, 1.32)
      return
    }
    if (p === 4 || p === 12) hit('snare', t, stage === 2 ? 0.66 : 0.57)
    // Keep the quarter-note pulse. Layer an answering break behind the first
    // two tracks, leaving the original drum-and-bass chart untouched.
    if (stage < 2 && !part.breakbeat) {
      const sync = stage === 0 ? [3, 7, 11, 14] : [3, 6, 9, 13]
      if (sync.includes(p)) {
        hit(
          'snare',
          t + unit * 0.055,
          p === sync[bar % 4] ? 0.23 : 0.115,
          stage === 0 ? 1.26 : 1.48,
        )
      }
      if (p === 10 && (bar % 2 || part.drop)) hit('kick', t, 0.46, 1.32)
      if (p === 15 && bar % 4 === 3) hit('snare', t, 0.29, 1.13)
      if (part.drop && p % 4 === 3) hit('hat', t + unit * 0.5, 0.11, 3.2)
      if (stage === 0 && [3, 7, 10, 15].includes(p)) {
        // Short, detuned bass answers between the main stabs.
        note('stab', key + 12 + (p === 15 ? 7 : 0), t, 0.82, 0.255, -0.32)
        note('stab', key + 12 + (p === 15 ? 7 : 0), t, 0.82, 0.21, 0.32)
      }
      if (stage === 1 && [2, 5, 9, 14].includes(p)) {
        // Gated counter-melody against the held trance lead.
        const n = chord[(bar + Math.floor(p / 4)) % 4]
        note('stab', key + 24 + n, t, 1.22, 0.2, p < 8 ? -0.55 : 0.55)
        note('arp', key + 36 + n, t, 0.9, 0.12, p < 8 ? 0.55 : -0.55)
      }
    }
    if (stage === 2 && [3, 9, 15].includes(p)) hit('snare', t, 0.16, 1.17)
    if (part.breakbeat && p >= 8) return
    if (combo >= 50 && [2, 10].includes(p)) hit('wash', t, 0.095, 3)
    if (p % 4 === 2) hit('hat', t, 0.19, stage === 1 ? 0.92 : 1.25)
    else if (p % 2 === 0 || part.rush || stage === 2 || (stage === 0 ? p % 4 === 1 : p % 4 === 3))
      hit('hat', t, p % 2 ? 0.062 : 0.105, 2.85)

    if (track.bass.includes(p)) {
      const jump = (stage === 0 && p % 8 === 3) || (stage === 1 && p % 4 === 3 && part.drop)
      const len =
        stage === 2 ? (p === 6 ? 3.55 : 2.4) : stage === 1 ? 0.78 : p % 8 === 2 ? 0.8 : 1.6
      note('bass', key + (jump ? 12 : 0), t, len, 0.48)
    }
    if (track.stabs.includes(p) && !part.breakbeat) {
      const inversion = root >= 7 ? -12 : 0
      chord
        .slice(0, 3)
        .forEach((n, i) =>
          note(
            'stab',
            key + 24 + inversion + n,
            t,
            stage === 1 ? 7 : 1.35,
            part.drop ? 0.115 : 0.085,
            (i - 1) * 0.65,
          ),
        )
    }
    if (part.drop && [2, 6, 10, 14].includes(p)) {
      note('stab', key + 12, t, 1.35, 0.18)
    }
    if ((stage === 1 || part.arp) && (p % 2 === 1 || part.rush)) {
      const n = chord[[0, 2, 1, 3, 2, 1, 2, 3][Math.floor(p / 2)]]
      note('arp', key + 36 + n, t, 0.64, combo >= 12 ? 0.097 : 0.072, p % 4 >= 2 ? 0.64 : -0.64)
    }
    const line = track.hook[lineIndex]
    for (const [onset, pitch, len] of line) {
      if (onset !== p) continue
      note('lead', tonic + 36 + pitch, t, len * 0.91, part.drop ? 0.205 : 0.165)
      if (part.harmony) note('arp', tonic + 48 + pitch, t, len * 0.8, 0.094, 0.3)
    }
  }
  return { step, stop: () => master.disconnect() }
}
