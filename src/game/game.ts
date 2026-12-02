import { BOSS_CLEAR_REPAIR, GATE } from './constants'
import { RNG } from './rng'
import { loadRecords, resolveStorage, saveRecords, type StorageLike } from './settings'
import { isBossWave } from './waves'
import { applyUpgrade, rollUpgrades, type UpgradeCard, type UpgradeState } from './upgrades'
import { World, type GameEvent } from './world'

export type Phase = 'title' | 'playing' | 'upgrade' | 'paused' | 'gameover'

export const FIXED_STEP = 1 / 120
/**
 * Victory beat between the last monster dying and the reward draft: the table
 * keeps playing for a second so the balls finish their arcs (and the WAVE CLEAR
 * banner lands) instead of freezing mid-flight.
 */
export const WAVE_CLEAR_DELAY = 1.0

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
  /** Career bests, loaded from storage at boot and written back on a new best. */
  bestScore = 0
  bestWave = 0
  /** True when the run that just ended beat the stored best score. */
  recordRun = false
  runTime = 0
  /** Seconds of brief simulation freeze left (impact hitstop). Cosmetic only. */
  hitstop = 0
  /** Seconds left in the post-wave victory beat (0 = not clearing). */
  clearDelay = 0

  /** Gate HP actually restored by the boss-clear bonus for the wave being cleared. */
  bossClearRepair = 0

  private rng: RNG
  private accumulator = 0
  private readonly step: number

  constructor(
    seed: number = Date.now() & 0x7fffffff,
    step = FIXED_STEP,
    private recordStorage: StorageLike | null = resolveStorage(),
  ) {
    this.rng = new RNG(seed)
    this.step = step
    this.world = new World(this.rng)
    const records = loadRecords(this.recordStorage)
    this.bestScore = records.bestScore
    this.bestWave = records.bestWave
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
    this.clearDelay = 0
    this.bossClearRepair = 0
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

    // Victory beat: the wave is already won, so nothing spawns and nothing can
    // undo it. The table keeps simulating (balls bounce, effects settle) for
    // WAVE_CLEAR_DELAY seconds, then the draft opens.
    if (this.clearDelay > 0) {
      this.simulate(dt)
      this.clearDelay = Math.max(0, this.clearDelay - dt)
      if (this.world.gate.hp <= 0) {
        this.endRun()
        return
      }
      if (this.clearDelay === 0) this.openUpgradeDraft()
      return
    }

    // Hitstop: a boss kill or a very fast ball impact freezes the simulation
    // for a few frames so the hit lands. Events already queued still surface.
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt)
      this.events.push(...this.world.drainEvents())
      return
    }

    this.simulate(dt)

    if (this.world.gate.hp <= 0) {
      this.endRun()
      return
    }

    if (this.world.isWaveCleared()) this.beginClearDelay()
  }

  /** One frame of the fixed-step simulation plus the events it produced. */
  private simulate(dt: number): void {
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
  }

  private endRun(): void {
    this.phase = 'gameover'
    const score = this.world.score
    this.recordRun = score > 0 && score > this.bestScore
    this.bestScore = Math.max(this.bestScore, score)
    this.bestWave = Math.max(this.bestWave, this.wave)
    this.persistRecords()
    this.events.push({ type: 'gameOver' })
  }

  /**
   * Writes the career bests after a run ends, and again when the player clears
   * a wave — so a record set deep into a run survives closing the tab instead
   * of waiting for a game over that may never come.
   */
  private persistRecords(): void {
    saveRecords({ bestScore: this.bestScore, bestWave: this.bestWave }, this.recordStorage)
  }

  /**
   * The last monster is down: announce it and start the victory beat. The draft
   * is held back for WAVE_CLEAR_DELAY so the final shot can play out.
   */
  private beginClearDelay(): void {
    this.clearDelay = WAVE_CLEAR_DELAY
    // A boss wave repairs the gate on the way out. Book only what the gate
    // actually took (it may already be at full HP) so the banner never claims
    // more than was healed.
    this.bossClearRepair = 0
    if (isBossWave(this.wave)) {
      const before = this.world.gate.hp
      this.world.repairGate(BOSS_CLEAR_REPAIR)
      const restored = this.world.gate.hp - before
      this.bossClearRepair = restored
      if (restored > 0) {
        this.world.popups.push({
          x: GATE.cx,
          y: 718,
          vy: -34,
          text: `+${restored}`,
          color: '#8dff9a',
          size: 14,
          life: 1.2,
          maxLife: 1.2,
        })
        this.events.push({ type: 'bossRepair', value: restored })
      }
    }
    this.events.push({ type: 'waveClear', value: this.wave })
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
    this.clearDelay = 0
    this.hitstop = 0
    this.offers = rollUpgrades(this.world, this.state, this.rng, 3)
  }

  /** Picks one of the offered cards and starts the next wave. */
  chooseUpgrade(id: string): UpgradeCard | null {
    if (this.phase !== 'upgrade') return null
    const card = this.offers.find((offer) => offer.id === id)
    if (!card) return null
    applyUpgrade(this.world, this.state, card)
    this.events.push({ type: 'upgrade', value: this.wave })
    this.wave += 1
    if (this.wave > this.bestWave) {
      this.bestWave = this.wave
      this.persistRecords()
    }
    this.clearDelay = 0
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
