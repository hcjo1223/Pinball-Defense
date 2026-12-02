import { RNG } from './rng'
import { applyUpgrade, rollUpgrades, type UpgradeCard, type UpgradeState } from './upgrades'
import { World, type GameEvent } from './world'

export type Phase = 'title' | 'playing' | 'upgrade' | 'paused' | 'gameover'

export const FIXED_STEP = 1 / 120

export interface RunSummary {
  wave: number
  score: number
  kills: number
  gateHp: number
  time: number
}

/**
 * Drives the whole session: fixed-step simulation, wave pacing, the
 * roguelite reward draft and the title/pause/game-over state machine.
 * It touches no DOM so it can be tested headless.
 */
export class Game {
  world: World
  phase: Phase = 'title'
  wave = 0
  offers: UpgradeCard[] = []
  state: UpgradeState = { stacks: {} }
  events: GameEvent[] = []
  bestScore = 0
  runTime = 0
  /** Seconds of brief simulation freeze left (impact hitstop). Cosmetic only. */
  hitstop = 0

  private rng: RNG
  private accumulator = 0
  private readonly step: number

  constructor(seed: number = Date.now() & 0x7fffffff, step = FIXED_STEP) {
    this.rng = new RNG(seed)
    this.step = step
    this.world = new World(this.rng)
  }

  // ---------------------------------------------------------------- lifecycle

  start(): void {
    this.world = new World(this.rng)
    this.state = { stacks: {} }
    this.offers = []
    this.events = []
    this.accumulator = 0
    this.runTime = 0
    this.hitstop = 0
    this.wave = 1
    this.world.beginWave(1)
    this.world.launchBall()
    this.phase = 'playing'
    this.events.push({ type: 'waveStart', value: 1 })
  }

  restart(): void {
    this.start()
  }

  togglePause(): void {
    if (this.phase === 'playing') this.phase = 'paused'
    else if (this.phase === 'paused') this.phase = 'playing'
  }

  pause(): void {
    if (this.phase === 'playing') this.phase = 'paused'
  }

  resume(): void {
    if (this.phase === 'paused') this.phase = 'playing'
  }

  // ------------------------------------------------------------------- input

  setFlipper(side: 'left' | 'right', pressed: boolean): void {
    if (this.phase !== 'playing') {
      if (pressed) this.world.setFlipper(side, false)
      return
    }
    this.world.setFlipper(side, pressed)
  }

  releaseFlippers(): void {
    this.world.releaseFlippers()
  }

  nudge(direction: -1 | 0 | 1): boolean {
    if (this.phase !== 'playing') return false
    return this.world.nudge(direction)
  }

  // -------------------------------------------------------------------- loop

  update(dt: number): void {
    if (this.phase !== 'playing') return
    this.runTime += dt

    // Hitstop: a boss kill or a very fast ball impact freezes the simulation
    // for a few frames so the hit lands. Events already queued still surface.
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt)
      this.events.push(...this.world.drainEvents())
      return
    }

    this.accumulator += Math.min(dt, 0.1)

    let steps = 0
    while (this.accumulator >= this.step && steps < 12) {
      this.world.step(this.step)
      this.accumulator -= this.step
      steps += 1
    }
    if (steps === 12) this.accumulator = 0

    const fresh = this.world.drainEvents()
    this.events.push(...fresh)
    this.applyHitstop(fresh)

    if (this.world.gate.hp <= 0) {
      this.phase = 'gameover'
      this.bestScore = Math.max(this.bestScore, this.world.score)
      this.events.push({ type: 'gameOver' })
      return
    }

    if (this.world.isWaveCleared()) this.openUpgradeDraft()
  }

  /** Boss kills stop the table for 70 ms; huge ball hits for a couple frames. */
  private applyHitstop(events: GameEvent[]): void {
    for (const event of events) {
      if (event.type === 'kill' && event.value === 1) {
        this.hitstop = Math.max(this.hitstop, 0.07)
        return
      }
      if (event.type === 'hit' && this.fastestBallSpeed() > 1180) {
        this.hitstop = Math.max(this.hitstop, 0.03)
      }
    }
  }

  private fastestBallSpeed(): number {
    let speed = 0
    for (const ball of this.world.balls) {
      speed = Math.max(speed, Math.hypot(ball.vx, ball.vy))
    }
    return speed
  }

  private openUpgradeDraft(): void {
    this.phase = 'upgrade'
    this.offers = rollUpgrades(this.world, this.state, this.rng, 3)
    this.events.push({ type: 'waveClear', value: this.wave })
  }

  /** Picks one of the offered cards and starts the next wave. */
  chooseUpgrade(id: string): UpgradeCard | null {
    if (this.phase !== 'upgrade') return null
    const card = this.offers.find((offer) => offer.id === id)
    if (!card) return null
    applyUpgrade(this.world, this.state, card)
    this.events.push({ type: 'upgrade', value: this.wave })
    this.wave += 1
    this.world.beginWave(this.wave)
    this.offers = []
    this.phase = 'playing'
    this.events.push({ type: 'waveStart', value: this.wave })
    return card
  }

  drainEvents(): GameEvent[] {
    if (this.events.length === 0) return []
    const out = this.events
    this.events = []
    return out
  }

  get summary(): RunSummary {
    return {
      wave: this.wave,
      score: this.world.score,
      kills: this.world.kills,
      gateHp: this.world.gate.hp,
      time: this.runTime,
    }
  }
}
