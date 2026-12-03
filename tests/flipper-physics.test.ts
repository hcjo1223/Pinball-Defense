import { describe, expect, it } from 'vitest'
import { Flipper, flipperCollisionRadius, flipperKickDirection } from '../src/game/flipper'
import { distanceToSegment } from '../src/game/geometry'
import { RNG } from '../src/game/rng'
import { World } from '../src/game/world'

const STEP = 1 / 120

function worldWithBall(seed = 5) {
  const world = new World(new RNG(seed))
  const ball = world.launchBall()
  world.releasePlunger()
  world.drainEvents()
  return { world, ball }
}

/** Distance from a point to a flipper capsule posed at `angle`. */
function distanceToFlipper(flipper: Flipper, angle: number, x: number, y: number): number {
  const tip = flipper.tipAt(angle)
  return distanceToSegment(x, y, flipper.pivot.x, flipper.pivot.y, tip.x, tip.y)
}

describe('flipper swing sweep', () => {
  it('samples the whole arc of a fast step, oldest first', () => {
    const flipper = new Flipper({
      pivot: { x: 140, y: 700 },
      length: 77,
      thickness: 15,
      restAngle: 0.56,
      activeAngle: -0.62,
    })
    flipper.prevAngle = 0.56
    flipper.angle = 0.56 - 22 * STEP
    const angles = flipper.sweepAngles()
    expect(angles[0]).toBeCloseTo(0.56, 6)
    expect(angles[angles.length - 1]).toBeCloseTo(flipper.angle, 6)
    // No gap in the arc is wider than a ball radius at the tip.
    for (let i = 1; i < angles.length; i++) {
      expect(Math.abs(angles[i] - angles[i - 1])).toBeLessThanOrEqual(0.055 + 1e-9)
      expect(angles[i]).toBeLessThan(angles[i - 1])
    }
  })

  it('leaves a still flipper with just its current pose', () => {
    const flipper = new Flipper({
      pivot: { x: 140, y: 700 },
      length: 77,
      thickness: 15,
      restAngle: 0.56,
      activeAngle: -0.62,
    })
    expect(flipper.sweepAngles()).toEqual([flipper.angle])
  })

  it('catches a ball the stroke swept over between two frames', () => {
    // One 1/30 s step turns the flipper through most of its swing. The ball sits
    // above the gate where the tip passes at the top of the stroke: both the
    // pose at the start of the step and the pose at the end are more than a
    // ball away from it. Only the arc the capsule travelled through reaches it
    // — the old single-pose check whiffed. The spot follows the flipper's
    // gentle-ramp pose (pivot 119.25,716, rest 0.42, length 71).
    const { world, ball } = worldWithBall()
    const flipper = world.flippers[0]
    const rest = flipper.angle
    const reach = flipperCollisionRadius(flipper.radius, true) + ball.r

    ball.x = 205.25
    ball.y = 718
    ball.vx = 0
    ball.vy = 0
    expect(distanceToFlipper(flipper, rest, ball.x, ball.y)).toBeGreaterThan(reach + 10)
    expect(distanceToFlipper(flipper, rest - 22 / 30, ball.x, ball.y)).toBeGreaterThan(reach + 10)

    world.setFlipper('left', true)
    world.step(1 / 30)

    // Struck by the sweep and lifted up the field, not left dead in the arc.
    expect(ball.vy).toBeLessThan(-400)
  })
})

describe('flipper edge scoop', () => {
  it('scoops up a ball resting just under the tip edge', () => {
    // The ball sits on the outer shoulder of the tip: 17.5 px out, just past
    // the resting capsule but inside the swing's reach, with the normal only a
    // touch below the flipper line (ny ≈ +0.10). The old `ny < -0.05` test
    // swallowed this swing; the stroke must lift it.
    const { world, ball } = worldWithBall()
    const flipper = world.flippers[0]
    const tip = flipper.tipAt(flipper.angle)
    const reach = flipperCollisionRadius(flipper.radius, false) + ball.r
    const angleToBall = 6 * (Math.PI / 180)

    ball.x = tip.x + Math.cos(angleToBall) * (reach + 1.5)
    ball.y = tip.y + Math.sin(angleToBall) * (reach + 1.5)
    ball.vx = 0
    ball.vy = 0
    // A resting flipper cannot reach it.
    expect(distanceToFlipper(flipper, flipper.angle, ball.x, ball.y)).toBeGreaterThan(reach)

    world.setFlipper('left', true)
    world.step(STEP)

    expect(ball.vy).toBeLessThan(-300)
  })
})

describe('flipper kick direction', () => {
  it('blends a tip hit off the side normal and up the field', () => {
    // A contact on the rounded tip points mostly sideways; the swing's tangent
    // (up and slightly inward) must pull the shot upward.
    const dir = flipperKickDirection({ nx: 0.95, ny: -0.1 }, { x: -0.45, y: -0.89 }, 0.95)
    expect(Math.hypot(dir.x, dir.y)).toBeCloseTo(1, 6)
    expect(dir.y).toBeLessThan(-0.6)
    expect(dir.y).toBeLessThan(-0.1 - 0.5)
  })

  it('keeps the flat-face shot on its normal', () => {
    // Mid-face the normal already points up, so the small tip blend barely
    // changes the heading.
    const dir = flipperKickDirection({ nx: 0.1, ny: -0.99 }, { x: -0.5, y: -0.87 }, 0.4)
    expect(Math.hypot(dir.x, dir.y)).toBeCloseTo(1, 6)
    expect(dir.y).toBeLessThan(-0.95)
    expect(Math.abs(dir.x)).toBeLessThan(0.2)
  })

  it('never lets a stroke send the ball sideways or down', () => {
    for (const normal of [
      { nx: 1, ny: 0.2 },
      { nx: 0.2, ny: 1 },
      { nx: -0.9, ny: 0.3 },
      { nx: 0, ny: 1 },
    ]) {
      const dir = flipperKickDirection(normal, { x: 0.4, y: 0.9 }, 1)
      expect(dir.y, `normal ${normal.nx}/${normal.ny}`).toBeLessThanOrEqual(-0.35)
      expect(Math.hypot(dir.x, dir.y)).toBeCloseTo(1, 6)
    }
  })

  it('sends a tip shot up the table instead of into the side wall', () => {
    const { world, ball } = worldWithBall()
    const flipper = world.flippers[0]
    // A late catch on the upper shoulder of the tip: the pure capsule normal
    // points 45° up and out, a shot that skates toward the right wall.
    ball.x = flipper.tip.x + 11.7
    ball.y = flipper.tip.y - 11.7
    ball.vx = 0
    ball.vy = 0

    world.setFlipper('left', true)
    let minVy = 0
    let maxVx = 0
    for (let i = 0; i < 20; i++) {
      world.step(STEP)
      minVy = Math.min(minVy, ball.vy)
      maxVx = Math.max(maxVx, Math.abs(ball.vx))
    }
    expect(minVy).toBeLessThan(-500)
    // The shot climbs: its upward speed outruns its sideways speed.
    expect(-minVy).toBeGreaterThan(maxVx)
  })
})
