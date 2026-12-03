import type { GameEvent } from './world'
import { LEGACY_MUTE_KEY, type GameSettings } from './settings'

type WaveType = OscillatorType

const MUTE_KEY = LEGACY_MUTE_KEY
/** Master gain before the volume slider: 0.9 keeps the mix from clipping. */
const BASE_GAIN = 0.9

/**
 * All sound effects are synthesised with the Web Audio API — no audio files,
 * no network. The context is created lazily on the first user gesture so
 * mobile browsers allow playback.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private lastHitAt = 0
  muted = false
  /** 0..1, the settings screen's volume slider. */
  private volume = 0.8

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1'
    } catch {
      this.muted = false
    }
  }

  get ready(): boolean {
    return this.ctx !== null
  }

  /** Must be called from a user gesture (tap / key press). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    this.ctx = new Ctor()
    this.master = this.ctx.createGain()
    this.master.gain.value = this.masterGain
    this.master.connect(this.ctx.destination)
  }

  /**
   * Applies the settings screen's sound options. The gain is ramped over a few
   * milliseconds rather than stepped, so dragging the volume slider does not
   * crackle.
   */
  applySettings(settings: Pick<GameSettings, 'sfxOn' | 'volume'>): void {
    this.muted = !settings.sfxOn
    this.volume = Math.min(1, Math.max(0, settings.volume / 100))
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0')
    } catch {
      /* storage may be unavailable */
    }
    this.applyGain()
  }

  /** 0..1 of the master gain that the current mute/volume state produces. */
  private get masterGain(): number {
    return this.muted ? 0 : BASE_GAIN * this.volume
  }

  private applyGain(): void {
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.masterGain, this.ctx.currentTime, 0.02)
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0')
    } catch {
      /* storage may be unavailable */
    }
    this.applyGain()
    return this.muted
  }

  /**
   * A short two-note chime for the volume slider. It follows the same master
   * gain as everything else, so the player hears exactly the level they set —
   * and hears nothing while the effects are switched off.
   */
  preview(): void {
    if (!this.ctx || this.muted || this.volume <= 0) return
    this.tone('square', 660, 880, 0.09, 0.16)
    this.tone('triangle', 990, 990, 0.14, 0.11, 0.08)
  }

  private get now(): number {
    return this.ctx ? this.ctx.currentTime : 0
  }

  private tone(
    type: WaveType,
    freq: number,
    freqEnd: number,
    duration: number,
    gain: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.master || this.muted) return
    const t0 = this.now + delay
    const osc = this.ctx.createOscillator()
    const env = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(20, freq), t0)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration)
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
    osc.connect(env).connect(this.master)
    osc.start(t0)
    osc.stop(t0 + duration + 0.02)
  }

  private noise(duration: number, gain: number, cutoff: number, delay = 0): void {
    if (!this.ctx || !this.master || this.muted) return
    if (!this.noiseBuffer) {
      const length = Math.floor(this.ctx.sampleRate * 1)
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
      this.noiseBuffer = buffer
    }
    const t0 = this.now + delay
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(Math.max(0.0002, gain), t0)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
    src.connect(filter).connect(env).connect(this.master)
    src.start(t0)
    src.stop(t0 + duration + 0.02)
  }

  play(event: GameEvent): void {
    if (this.muted || !this.ctx) return
    switch (event.type) {
      case 'flipper':
        this.tone('square', 190, 95, 0.07, 0.07)
        this.noise(0.04, 0.03, 1400)
        break
      case 'bumper':
        this.tone('triangle', 760, 420, 0.13, 0.09)
        break
      case 'arrow':
        // A bowstring: a quick downward square chirp over a thin air noise.
        this.tone('square', 1180, 520, 0.06, 0.03)
        this.noise(0.05, 0.025, 5200)
        break
      case 'pierce':
        // The punch-through: a bright descending sweep, quiet enough to sit
        // under the kill sound it comes with.
        this.tone('sine', 1400, 520, 0.1, 0.05)
        this.noise(0.07, 0.03, 6000)
        break
      case 'hit':
        if (this.now - this.lastHitAt < 0.045) break
        this.lastHitAt = this.now
        this.noise(0.045, 0.06, 2600)
        this.tone('square', 520, 300, 0.05, 0.04)
        break
      case 'cast':
        this.tone('sine', 620, 980, 0.18, 0.05)
        this.tone('triangle', 930, 1240, 0.14, 0.04, 0.06)
        break
      case 'kill':
        this.tone('square', 460, 780, 0.09, 0.05)
        break
      case 'coil':
        this.tone('sawtooth', 1500, 180, 0.2, 0.07)
        this.noise(0.12, 0.05, 4200)
        break
      case 'furnace':
        this.noise(0.22, 0.05, 900)
        break
      case 'accelerator':
        this.tone('sine', 320, 1250, 0.14, 0.06)
        break
      case 'launch':
        this.tone('sine', 220, 900, 0.2, 0.07)
        break
      case 'plunger':
        this.tone('triangle', 150, 70, 0.1, 0.05)
        this.noise(0.06, 0.02, 800)
        break
      case 'gateHit':
        this.tone('sine', 160, 48, 0.32, 0.2)
        this.noise(0.18, 0.1, 700)
        break
      case 'ballLost':
        this.tone('sawtooth', 340, 90, 0.28, 0.08)
        break
      case 'drain':
        this.tone('sine', 110, 45, 0.5, 0.16)
        break
      case 'nudge':
        this.noise(0.12, 0.09, 320)
        break
      case 'waveClear': {
        const notes = [523.25, 659.25, 783.99, 1046.5]
        notes.forEach((f, i) => this.tone('triangle', f, f, 0.16, 0.075, i * 0.085))
        break
      }
      case 'upgrade':
        this.tone('triangle', 660, 660, 0.14, 0.08)
        this.tone('triangle', 990, 990, 0.22, 0.07, 0.09)
        break
      case 'waveStart':
        this.tone('square', 300, 300, 0.09, 0.05)
        this.tone('square', 450, 450, 0.12, 0.05, 0.1)
        break
      case 'boss':
        this.tone('sawtooth', 96, 58, 0.7, 0.11)
        this.noise(0.6, 0.07, 420)
        break
      case 'gameOver': {
        const notes = [392, 311.13, 261.63, 196, 130.81]
        notes.forEach((f, i) => this.tone('sawtooth', f, f * 0.98, 0.3, 0.08, i * 0.17))
        break
      }
      default:
        break
    }
  }
}
