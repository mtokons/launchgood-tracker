/** Synthesised alert sounds (no audio files) plus a small on-screen toast. */

const KEY = 'lgt.sound'
let ctx = null
let enabled = safeGet(KEY) !== 'off'

function safeGet(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function audio() {
  if (!ctx) {
    const Ctor = window.AudioContext || window.webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function tone({ freq, start, duration, type = 'sine', gain = 0.18, slideTo }) {
  const ac = audio()
  if (!ac) return
  const t0 = ac.currentTime + start
  const osc = ac.createOscillator()
  const amp = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration)
  amp.gain.setValueAtTime(0.0001, t0)
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.02)
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  osc.connect(amp).connect(ac.destination)
  osc.start(t0)
  osc.stop(t0 + duration + 0.05)
}

/** Happy rising arpeggio ending on a bright chord. */
export function playUp() {
  if (!enabled) return
  ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
    tone({ freq, start: i * 0.11, duration: 0.22, type: 'triangle' }),
  )
  ;[1046.5, 1318.5, 1568].forEach((freq) =>
    tone({ freq, start: 0.46, duration: 0.7, type: 'sine', gain: 0.1 }),
  )
  navigator.vibrate?.([80, 40, 80])
}

/** Low, falling warning pulses. */
export function playDown() {
  if (!enabled) return
  ;[
    [330, 0],
    [277, 0.26],
    [220, 0.52],
  ].forEach(([freq, start]) =>
    tone({ freq, start, duration: 0.3, type: 'sawtooth', gain: 0.13, slideTo: freq * 0.8 }),
  )
  tone({ freq: 110, start: 0.8, duration: 0.5, type: 'square', gain: 0.07, slideTo: 80 })
  navigator.vibrate?.([220, 100, 220, 100, 320])
}

export const isSoundOn = () => enabled

export function setSound(on) {
  enabled = on
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* storage unavailable */
  }
  if (on) audio()
}

/** Browsers only allow audio after a user gesture; resume on the first one. */
export function unlockOnFirstGesture() {
  const unlock = () => {
    if (enabled) audio()
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
}

let toastTimer = null
let titleTimer = null
const baseTitle = document.title

export function showToast(el, { kind, text }) {
  el.className = `toast toast--${kind}`
  el.textContent = text
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    el.hidden = true
  }, 9000)

  clearTimeout(titleTimer)
  document.title = `${kind === 'up' ? '▲' : '▼'} ${text}`
  titleTimer = setTimeout(() => {
    document.title = baseTitle
  }, 10_000)
}
