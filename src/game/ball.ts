import { BALL_BASE_R } from './constants'

export interface Ball {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  alive: boolean
  /** Remaining seconds of flame enchantment (furnace or permanent upgrade). */
  fireT: number
  /** Remaining seconds of pierce shockwave (accelerator Lv.2+). */
  pierceT: number
  /** Knockback of the pierce buff this ball picked up. */
  pierceKnock: number
  /** Temporary multiball spawn: disappears when this hits 0. */
  ttl: number
  trail: { x: number; y: number }[]
  /** Per-monster hit cooldown so one contact resolves once, not every substep. */
  hitCooldowns: Map<number, number>
  /**
   * The flipper swing that last kicked this ball, per flipper index. The swing
   * impulse lands once per swing instead of every frame the flipper sweeps
   * through the ball, so the contact position keeps its say over the power.
   */
  flipSwing: Map<number, number>
  /** Cosmetic spin used by the renderer. */
  spin: number
  /** Seconds since the stuck watch last checked this ball. */
  stuckT: number
  /** Distance travelled since the last stuck check. */
  stuckPath: number
  /** Where the ball was when the stuck watch last reset (anti-wedge). */
  anchorX: number
  anchorY: number
  /** Held on the plunger spring, waiting for the shot. */
  held: boolean
  /** Lateral angle the plunger will fire at. */
  launchAngle: number
  /** Seconds this ball has been idle inside the plunger lane. */
  laneT: number
}

let nextBallId = 1

export function createBall(x: number, y: number, vx: number, vy: number, radius = BALL_BASE_R): Ball {
  return {
    id: nextBallId++,
    x,
    y,
    vx,
    vy,
    r: radius,
    alive: true,
    fireT: 0,
    pierceT: 0,
    pierceKnock: 0,
    ttl: 0,
    trail: [],
    hitCooldowns: new Map(),
    flipSwing: new Map(),
    spin: Math.random() * Math.PI * 2,
    stuckT: 0,
    stuckPath: 0,
    anchorX: x,
    anchorY: y,
    held: false,
    launchAngle: 0,
    laneT: 0,
  }
}

export function resetBallIds(): void {
  nextBallId = 1
}
