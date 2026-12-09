/**
 * ТЗ §15.2. Фоли синтезируется на Web Audio — без единого звукового файла.
 * Игра состоит из бумаги, и бумага должна звучать. Штамп — главный звук игры:
 * тяжёлый низ, три вариации, чтобы его хотелось ставить.
 */

export type FoleyName =
  | 'stamp' | 'paperTake' | 'paperDrop' | 'pageTurn' | 'drawer'
  | 'clickPen' | 'keyTap' | 'found' | 'interrupt' | 'returnToTray'
  | 'lightsOut' | 'markerBoard'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let ambienceGain: GainNode | null = null
let ambienceOn = false
let stampVariation = 0

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
    master = ctx.createGain()
    master.gain.value = 0.7
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

export function setFoleyVolume(v: number): void {
  if (master) master.gain.value = Math.max(0, Math.min(1, v))
}

/** Короткий шумовой буфер — основа всех бумажных звуков. */
function noiseBuffer(c: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(c.sampleRate * seconds))
  const buf = c.createBuffer(1, len, c.sampleRate)
  const data = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.035 * white) / 1.035
    data[i] = last * 3.2
  }
  return buf
}

type NoiseOpts = {
  duration: number
  type: BiquadFilterType
  freq: number
  q?: number
  gain?: number
  attack?: number
  sweepTo?: number
}

function noise(c: AudioContext, o: NoiseOpts): void {
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c, o.duration)
  const filter = c.createBiquadFilter()
  filter.type = o.type
  filter.frequency.setValueAtTime(o.freq, c.currentTime)
  if (o.sweepTo) filter.frequency.exponentialRampToValueAtTime(o.sweepTo, c.currentTime + o.duration)
  filter.Q.value = o.q ?? 0.8
  const g = c.createGain()
  const peak = o.gain ?? 0.3
  const attack = o.attack ?? 0.004
  g.gain.setValueAtTime(0.0001, c.currentTime)
  g.gain.exponentialRampToValueAtTime(peak, c.currentTime + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + o.duration)
  src.connect(filter).connect(g).connect(master!)
  src.start()
  src.stop(c.currentTime + o.duration + 0.02)
}

function thud(c: AudioContext, freq: number, duration: number, gain: number): void {
  const osc = c.createOscillator()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, c.currentTime)
  osc.frequency.exponentialRampToValueAtTime(Math.max(28, freq * 0.4), c.currentTime + duration)
  const g = c.createGain()
  g.gain.setValueAtTime(gain, c.currentTime)
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration)
  osc.connect(g).connect(master!)
  osc.start()
  osc.stop(c.currentTime + duration + 0.02)
}

function tone(c: AudioContext, freq: number, duration: number, gain: number, type: OscillatorType = 'triangle'): void {
  const osc = c.createOscillator()
  osc.type = type
  osc.frequency.value = freq
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, c.currentTime)
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration)
  osc.connect(g).connect(master!)
  osc.start()
  osc.stop(c.currentTime + duration + 0.02)
}

export function play(name: FoleyName): void {
  const c = audio()
  if (!c || !master) return

  switch (name) {
    // Главный звук игры: удар дерева о бумагу и глухой низ стола под ним.
    case 'stamp': {
      stampVariation = (stampVariation + 1) % 3
      const v = [0, 0.06, -0.05][stampVariation] ?? 0
      noise(c, { duration: 0.05, type: 'bandpass', freq: 1500 + v * 900, q: 0.9, gain: 0.5, attack: 0.001 })
      thud(c, 86 + v * 22, 0.19, 0.55)
      thud(c, 168, 0.07, 0.2)
      break
    }
    case 'paperTake':
      noise(c, { duration: 0.16, type: 'highpass', freq: 1700, sweepTo: 3600, gain: 0.16 })
      break
    case 'paperDrop':
      noise(c, { duration: 0.2, type: 'lowpass', freq: 2600, sweepTo: 900, gain: 0.2 })
      thud(c, 120, 0.07, 0.1)
      break
    case 'pageTurn':
      noise(c, { duration: 0.26, type: 'bandpass', freq: 2400, q: 0.5, sweepTo: 1200, gain: 0.15 })
      break
    case 'drawer':
      noise(c, { duration: 0.3, type: 'lowpass', freq: 900, sweepTo: 420, gain: 0.2 })
      thud(c, 74, 0.13, 0.26)
      break
    case 'clickPen':
      noise(c, { duration: 0.03, type: 'highpass', freq: 3800, gain: 0.2, attack: 0.001 })
      break
    case 'keyTap':
      noise(c, { duration: 0.035, type: 'bandpass', freq: 2100, q: 1.4, gain: 0.1, attack: 0.001 })
      break
    // Найдено: тёплая, короткая, ничего триумфального. Её отсутствие должно тревожить.
    case 'found':
      tone(c, 523.25, 0.1, 0.08)
      tone(c, 784, 0.14, 0.05)
      break
    // Срыв фокуса (ТЗ §13.4)
    case 'interrupt':
      noise(c, { duration: 0.09, type: 'highpass', freq: 900, sweepTo: 4200, gain: 0.16, attack: 0.001 })
      tone(c, 196, 0.1, 0.06, 'sawtooth')
      break
    // Возврат документа: глухое падение листа в лоток. Никакого праздника.
    case 'returnToTray':
      noise(c, { duration: 0.22, type: 'lowpass', freq: 1400, sweepTo: 500, gain: 0.18 })
      thud(c, 96, 0.14, 0.16)
      break
    case 'lightsOut':
      noise(c, { duration: 0.04, type: 'highpass', freq: 2600, gain: 0.2, attack: 0.001 })
      thud(c, 58, 0.5, 0.14)
      break
    case 'markerBoard':
      noise(c, { duration: 0.34, type: 'bandpass', freq: 1150, q: 0.7, sweepTo: 1900, gain: 0.12 })
      break
    default:
      break
  }
}

/**
 * Звуковой ландшафт кабинета (ТЗ §15.1). Гул лампы и батарея — всегда.
 * Плотность растёт вместе с мурой: параметр density 0…1.
 */
export function startAmbience(volume: number): void {
  const c = audio()
  if (!c || !master || ambienceOn) return
  ambienceOn = true

  ambienceGain = c.createGain()
  ambienceGain.gain.value = volume
  ambienceGain.connect(master)

  // Гул люминесцентной лампы: 100 Гц с лёгкой нестабильностью — та, что мигает.
  const hum = c.createOscillator()
  hum.type = 'sawtooth'
  hum.frequency.value = 100
  const humFilter = c.createBiquadFilter()
  humFilter.type = 'lowpass'
  humFilter.frequency.value = 340
  const humGain = c.createGain()
  humGain.gain.value = 0.035
  hum.connect(humFilter).connect(humGain).connect(ambienceGain)
  hum.start()

  const flicker = c.createOscillator()
  flicker.type = 'sine'
  flicker.frequency.value = 0.27
  const flickerDepth = c.createGain()
  flickerDepth.gain.value = 0.014
  flicker.connect(flickerDepth).connect(humGain.gain)
  flicker.start()

  // Дальний шум здания
  const air = c.createBufferSource()
  air.buffer = noiseBuffer(c, 3)
  air.loop = true
  const airFilter = c.createBiquadFilter()
  airFilter.type = 'lowpass'
  airFilter.frequency.value = 280
  const airGain = c.createGain()
  airGain.gain.value = 0.05
  air.connect(airFilter).connect(airGain).connect(ambienceGain)
  air.start()
}

export function setAmbienceVolume(v: number): void {
  if (ambienceGain) ambienceGain.gain.value = Math.max(0, Math.min(1, v))
}
