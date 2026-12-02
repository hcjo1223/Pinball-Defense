import type { Vec } from './geometry'

export interface FlipperConfig {
  pivot: Vec
  length: number
  thickness: number
  restAngle: number
  activeAngle: number
}

export const FLIPPER_MAX_OMEGA = 22

/**
 * Extra reach (px) the flipper's collision capsule gains while it is swinging
 * upward. A stroke that only grazes the rubber with the very edge of the ball
 * still catches, so a well-timed press stops feeling like it slipped past.
 * The ball is pushed out of that sliver by at most this much, far less than a
 * dot on screen, so the resting contact is unchanged.
 */
export const FLIPPER_SWING_REACH = 1.75

/**
 * Flipper swing power: `BASE` is the part of the hit that goes into the ball
 * whatever the position, `POWER` is added at full angular speed at the tip.
 * Both are upward speeds in px/s along the contact normal.
 */
export const FLIPPER_KICK_BASE = 180
export const FLIPPER_KICK_POWER = 1140

/**
 * Contact strength along the flipper, where `u` is the distance from the pivot
 * divided by the flipper length (0 = pivot, 1 = tip), read as a fraction of
 * `FLIPPER_KICK_BASE + FLIPPER_KICK_POWER`.
 *
 * A flipper is a lever: the tip travels farthest in the same swing, so the ball
 * comes off fastest when it is caught out at the end. A knock near the pivot is
 * a soft touch, the middle is the reliable aiming zone, and the outer third is
 * the hard shot.
 */
export const FLIPPER_CONTACT_CURVE: Array<[number, number]> = [
  [0, 0.44],
  [0.3, 0.54],
  [0.35, 0.72],
  [0.6, 0.79],
  [0.8, 0.97],
  [1, 1],
]

/** Ease-in-out between two points of the curve, so there are no kinks. */
function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}

export function flipperSweetSpot(u: number): number {
  const t = u < 0 ? 0 : u > 1 ? 1 : u
  let prev = FLIPPER_CONTACT_CURVE[0]
  if (t <= prev[0]) return prev[1]
  for (let i = 1; i < FLIPPER_CONTACT_CURVE.length; i++) {
    const cur = FLIPPER_CONTACT_CURVE[i]
    if (t <= cur[0]) {
      const k = smoothstep((t - prev[0]) / (cur[0] - prev[0]))
      return prev[1] + (cur[1] - prev[1]) * k
    }
    prev = cur
  }
  return prev[1]
}

/** Upward speed a swing gives the ball at `u`; `swing` is 0..1 of full omega. */
export function flipperKickSpeed(u: number, swing: number): number {
  const w = swing < 0 ? 0 : swing > 1 ? 1 : swing
  return flipperSweetSpot(u) * (FLIPPER_KICK_BASE + FLIPPER_KICK_POWER * w)
}

/**
 * Radius (px) of the flipper capsule the ball collides with. While the flipper
 * is on its way up the capsule is a touch wider than the rubber, so a stroke
 * that only grazes it is still a hit.
 */
export function flipperCollisionRadius(radius: number, swinging: boolean): number {
  return radius + (swinging ? FLIPPER_SWING_REACH : 0)
}

/**
 * A rotating flipper. The collision shape is the capsule from `pivot` to `tip`
 * with radius `thickness / 2`; the impulse uses the contact point's velocity
 * (omega x r) so a moving flipper transfers real energy to the ball.
 */
export class Flipper {
  readonly config: FlipperConfig
  angle: number
  angularVelocity = 0
  active = false
  lengthScale = 1
  /** Counts swings (each press of a released flipper), so a ball is kicked once per swing. */
  swingId = 0

  constructor(config: FlipperConfig) {
    this.config = config
    this.angle = config.restAngle
  }

  get pivot(): Vec {
    return this.config.pivot
  }

  get length(): number {
    return this.config.length * this.lengthScale
  }

  get radius(): number {
    return this.config.thickness / 2
  }

  get tip(): Vec {
    return {
      x: this.pivot.x + Math.cos(this.angle) * this.length,
      y: this.pivot.y + Math.sin(this.angle) * this.length,
    }
  }

  press(): void {
    if (!this.active) this.swingId += 1
    this.active = true
  }

  release(): void {
    this.active = false
  }

  /** Advances the angle toward the pressed/rest angle at a fixed angular speed. */
  update(dt: number, maxOmega = FLIPPER_MAX_OMEGA): void {
    const target = this.active ? this.config.activeAngle : this.config.restAngle
    const diff = target - this.angle
    const maxStep = maxOmega * dt
    const step = diff > maxStep ? maxStep : diff < -maxStep ? -maxStep : diff
    this.angularVelocity = dt > 0 ? step / dt : 0
    this.angle += step
  }

  /** Velocity of the flipper surface at a world point (omega x r). */
  pointVelocity(px: number, py: number): Vec {
    const rx = px - this.pivot.x
    const ry = py - this.pivot.y
    return { x: -this.angularVelocity * ry, y: this.angularVelocity * rx }
  }
}
