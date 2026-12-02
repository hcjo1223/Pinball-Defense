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
  /** Temporary multiball spawn: disappears when this hits 0. */
  ttl: number
  trail: { x: number; y: number }[]
  /** Per-monster hit cooldown so one contact resolves once, not every substep. */
  hitCooldowns: Map<number, number>
  /** Cosmetic spin used by the renderer. */
  spin: number
  /** Seconds spent nearly motionless (used to free a wedged ball). */
  slowT: number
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
    ttl: 0,
    trail: [],
    hitCooldowns: new Map(),
    spin: Math.random() * Math.PI * 2,
    slowT: 0,
    held: false,
    launchAngle: 0,
    laneT: 0,
  }
}

export function resetBallIds(): void {
  nextBallId = 1
}
