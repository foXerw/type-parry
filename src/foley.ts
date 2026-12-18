// One-shot transients. The hot path only schedules buffer sources, even during IME input.
const turn = Math.PI * 2
const sin = (cycles: number) => Math.sin(turn * cycles)
const { exp } = Math

function synthesize(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate
  function sample(seconds: number, wave: (t: number, noise: number, air: number) => number) {
    const buf = ctx.createBuffer(1, Math.ceil(seconds * rate), rate)
    const data = buf.getChannelData(0)
    let prev = 0
    for (let i = 0; i < data.length; i++) {
      const t = i / rate,
        n = Math.random() * 2 - 1
      data[i] = wave(t, n, (n - prev) * 0.7) * Math.min(1, t * 5500, (seconds - t) * 160)
      prev = n
    }
    return buf
  }

  // A switch clicks once at contact and again when the stem bottoms out.
  function switchHit(t: number, air: number) {
    if (t < 0) return 0
    const shell = 0.55 * sin(309 * t) + 0.44 * sin(681 * t) + 0.36 * sin(1407 * t)
    return shell * exp(-186 * t) + (1.45 * air + 0.55 * sin(2806 * t)) * exp(-350 * t)
  }
  const key = sample(0.061, (t, _, air) =>
    Math.tanh(
      0.63 * switchHit(t, air) + switchHit(t - 0.0065, air) + 0.25 * sin(166 * t) * exp(-76 * t),
    ),
  )
  // Pitch dives into a low thump. A short, saturated midrange layer survives phone speakers.
  const body = sample(0.36, (t, noise, air) => {
    const phase = 52 * t + 2.5 * (1 - exp(-t * 42)) + 1.65 * (1 - exp(-t * 214))
    const bass = 1.65 * sin(phase) * exp(-t * 15)
    const crack = (sin(phase * 2.98) + noise * 0.73) * exp(-t * 43) + air * exp(-t * 128)
    return Math.tanh(bass + crack)
  })
  // Inharmonic partials ring out at different rates, with a second contact a few ms later.
  const steel = sample(0.54, (t, n, air) => {
    const ring =
      0.27 * sin(932 * t) * exp(-t * 16) +
      0.19 * sin(1445 * t) * exp(-t * 10) +
      (0.42 * sin(2381 * t) + 0.33 * sin(2410 * t) + 0.28 * sin(3817 * t)) * exp(-t * 15)
    const sparks = (air + 0.42 * n) * (exp(-t * 33) + 0.82 * exp(-Math.abs(t - 0.012) * 280))
    return Math.tanh(ring + 1.4 * sparks)
  })
  // A tuned mallet with a short bright attack and a much softer, longer fundamental.
  const bell = sample(0.64, (t) => {
    const p = 440 * t
    return (
      Math.min(1, t * 530) *
      (0.68 * sin(p) * exp(-t * 9) +
        0.23 * sin(2.006 * p) * exp(-t * 14) +
        0.24 * sin(3 * p) * exp(-t * 24) +
        0.2 * sin(4.21 * p) * exp(-t * 55))
    )
  })
  const glitch = sample(0.3, (t, noise) => {
    const pulse = t < 0.04 || (t > 0.052 && t < 0.083) || t > 0.11
    const x = Math.floor(t * 5500) / 5500
    const phase = 63 * x + 12 * (1 - exp(-x * 12))
    return (
      (pulse ? 1 : 0.14) *
      Math.tanh(1.6 * sin(phase) + sin(phase * 1.49) + noise * 0.36) *
      exp(-9 * t)
    )
  })
  // Blade sliding against the guard after the initial contact.
  const blade = sample(0.66, (t, _, air) => {
    const glint =
      sin(1923 * t + 4 * exp(-t * 30)) +
      0.72 * sin(1941 * t) +
      0.56 * sin(3373 * t) +
      0.44 * sin(4050 * t)
    const scrape = air * (1 + 0.38 * sin(t * 53)) * exp(-11 * t)
    return (0.36 * glint * exp(-7.8 * t) + scrape) * Math.min(1, t * 62)
  })
  const wind = sample(0.55, (_, n) => n)
  return { key, body, steel, bell, glitch, blade, wind }
}
type Kit = ReturnType<typeof synthesize>
const kits = new WeakMap<BaseAudioContext, Kit>()
export function foley(ctx: BaseAudioContext) {
  let kit = kits.get(ctx)
  if (!kit) {
    kit = synthesize(ctx)
    kits.set(ctx, kit)
  }
  return kit
}
