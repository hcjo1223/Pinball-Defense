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
 * Flipper swing power: `BASE` is the part of the hit that goes into the ball
 * whatever the position, `POWER` is added at full angular speed on the sweet
 * spot. Both are upward speeds in px/s along the contact normal.
 */
export const FLIPPER_KICK_BASE = 180
export const FLIPPER_KICK_POWER = 1050

/**
 * Contact strength along the flipper, where `u` is the distance from the pivot
 * divided by the flipper length (0 = pivot, 1 = tip).
 *
 * The inner/middle sweet spot (u ≈ 0.2 ~ 0.7) is full power. The very base is a
 * little soft, and past u = 0.7 the power falls away fast so a hit out on the
 * tip only scuffs the ball instead of launching it across the field.
 */
export function flipperSweetSpot(u: number): number {
  const t = u < 0 ? 0 : u > 1 ? 1 : u
  if (t <= 0.18) return 0.55 + (t / 0.18) * 0.45
  if (t <= 0.7) return 1
  return Math.max(0.42, 1 - 3.2 * (t - 0.7))
}

/** Upward speed a swing gives the ball at `u`; `swing` is 0..1 of full omega. */
export function flipperKickSpeed(u: number, swing: number): number {
  const w = swing < 0 ? 0 : swing > 1 ? 1 : swing
  return flipperSweetSpot(u) * (FLIPPER_KICK_BASE + FLIPPER_KICK_POWER * w)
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
