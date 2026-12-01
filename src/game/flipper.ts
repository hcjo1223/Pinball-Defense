import type { Vec } from './geometry'

export interface FlipperConfig {
  pivot: Vec
  length: number
  thickness: number
  restAngle: number
  activeAngle: number
}

export const FLIPPER_MAX_OMEGA = 26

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
