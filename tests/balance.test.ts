import { describe, expect, it } from 'vitest'
import { createBall } from '../src/game/ball'
import {
  DRAIN_PENALTY,
  GATE,
  H,
  LANE,
  MAX_BALL_SPEED,
  MULTIBALL_RESPAWN_DELAY,
  RESPAWN_DELAY,
} from '../src/game/constants'
import { RNG } from '../src/game/rng'
import { World } from '../src/game/world'

const STEP = 1 / 120

function run(world: World, seconds: number): void {
  const steps = Math.round(seconds / STEP)
  for (let i = 0; i < steps; i++) world.step(STEP)
}

function worldWithBall(seed = 5) {
  const world = new World(new RNG(seed))
  const ball = world.launchBall()
  world.releasePlunger()
  world.drainEvents()
  return { world, ball }
}

/**
 * Places the ball on the upper face of a flipper, `u` of the way from the pivot
 * to the tip, as if it had rolled down onto it.
 */
function placeOnFlipper(
  world: World,
  side: 'left' | 'right',
  u: number,
): ReturnType<typeof worldWithBall>['ball'] {
  const ball = world.balls.find((b) => b.held) ?? world.balls[0]
  const flipper = world.flippers[side === 'left' ? 0 : 1]
  const pivot = flipper.pivot
  const dirX = Math.cos(flipper.angle)
  const dirY = Math.sin(flipper.angle)
  const reach = flipper.radius + ball.r - 0.5
  // Perpendicular that points up on screen (negative y) for either flipper.
  let nx = dirY
  let ny = -dirX
  if (ny > 0) {
    nx = -nx
    ny = -ny
  }
  ball.x = pivot.x + dirX * (u * flipper.length) + nx * reach
  ball.y = pivot.y + dirY * (u * flipper.length) + ny * reach
  ball.vx = 0
  ball.vy = 0
  return ball
}

/** Highest upward speed the ball picks up from one swing. */
function swingAt(side: 'left' | 'right', u: number): number {
  const { world } = worldWithBall()
  const ball = placeOnFlipper(world, side, u)
  world.setFlipper(side, true)
  let minVy = 0
  for (let i = 0; i < 60; i++) {
    world.step(STEP)
    minVy = Math.min(minVy, ball.vy)
  }
  return minVy
}

describe('flipper contact curve', () => {
  it('launches firmly from the inner/middle sweet spot', () => {
    for (const side of ['left', 'right'] as const) {
      const sweet = swingAt(side, 0.45)
      expect(sweet, `${side} flipper sweet spot`).toBeLessThan(-900)
    }
  })

  it('only scuffs the ball with the outer tip of the flipper', () => {
    for (const side of ['left', 'right'] as const) {
      const sweet = swingAt(side, 0.45)
      const tip = swingAt(side, 0.95)
      // The tip still lifts the ball a little, but far weaker than the middle.
      expect(tip, `${side} flipper tip`).toBeLessThan(0)
      expect(tip, `${side} flipper tip is not a rocket`).toBeGreaterThan(-700)
      expect(tip / sweet, `${side} flipper tip/sweet ratio`).toBeGreaterThan(0.3)
      expect(tip / sweet, `${side} flipper tip/sweet ratio`).toBeLessThan(0.7)
    }
  })

  it('weakens the tip hit further from the pivot', () => {
    const middle = swingAt('left', 0.5)
    const outer = swingAt('left', 0.75)
    const tip = swingAt('left', 0.95)
    expect(middle).toBeLessThan(outer)
    expect(outer).toBeLessThan(tip)
  })

  it('lets a ball settle on a resting flipper instead of bouncing it', () => {
    const { world } = worldWithBall()
    const flipper = world.flippers[0]
    const ball = placeOnFlipper(world, 'left', 0.5)
    const surfaceY = ball.y
    let minVy = 0
    run(world, 0.4)
    for (let i = 0; i < 40; i++) {
      world.step(STEP)
      minVy = Math.min(minVy, ball.vy)
    }
    expect(flipper.active).toBe(false)
    // No pop-up: the ball rides the flipper down under gravity only.
    expect(minVy).toBeGreaterThan(-120)
    expect(ball.y).toBeGreaterThan(surfaceY)
  })
})

describe('multiball count', () => {
  function multiballWorld(seed = 7) {
    const { world, ball } = worldWithBall(seed)
    world.mods.maxBalls = 2
    world.addBall()
    expect(world.balls.length).toBe(2)
    return { world, ball }
  }

  const permanent = (world: World) => world.balls.filter((b) => b.ttl === 0).length

  it('replaces a drained ball so the player keeps two', () => {
    const { world } = multiballWorld()
    const gateBefore = world.gate.hp

    world.balls[0].x = GATE.cx
    world.balls[0].y = H + 80
    run(world, 0.05)
    expect(permanent(world)).toBe(1)
    // Losing one ball of a multiball is not a drain: the gate is untouched.
    expect(world.gate.hp).toBe(gateBefore)

    run(world, MULTIBALL_RESPAWN_DELAY + 0.2)
    expect(permanent(world)).toBe(2)
    expect(world.gate.hp).toBe(gateBefore)
  })

  it('rebuilds the whole set after every ball drains, charging the gate once', () => {
    const { world } = multiballWorld()
    const gateBefore = world.gate.hp
    for (const ball of world.balls) {
      ball.x = GATE.cx
      ball.y = H + 80
    }
    run(world, 0.05)
    expect(world.balls.length).toBe(0)
    expect(world.gate.hp).toBe(gateBefore - DRAIN_PENALTY)

    run(world, RESPAWN_DELAY + MULTIBALL_RESPAWN_DELAY + 0.5)
    expect(permanent(world)).toBe(2)
    // One drain, one penalty — no matter how many balls were lost.
    expect(world.gate.hp).toBe(gateBefore - DRAIN_PENALTY)
  })

  it('does not count temporary split balls toward the multiball set', () => {
    const { world } = multiballWorld()
    const temp = createBall(225, 420, 0, 0, world.ballRadius)
    temp.ttl = 0.3
    world.balls.push(temp)
    expect(world.balls.length).toBe(3)

    run(world, 0.5)
    expect(world.balls.includes(temp)).toBe(false)
    expect(permanent(world)).toBe(2)
    // The expired temp ball did not trigger an extra respawn.
    expect(world.balls.length).toBe(2)
  })
})

describe('wedged ball rescue', () => {
  it('never lets a ball hop on a bumper forever', () => {
    const { world, ball } = worldWithBall(5)
    const bumper = world.machines[0]
    ball.x = bumper.x
    ball.y = bumper.y - bumper.r - ball.r - 20
    ball.vx = 0
    ball.vy = 0
    let furthest = 0
    for (let i = 0; i < 120 * 5; i++) {
      world.step(STEP)
      furthest = Math.max(furthest, Math.hypot(ball.x - bumper.x, ball.y - bumper.y))
      if (!ball.alive) break
    }
    expect(!ball.alive || furthest > 120).toBe(true)
  })

  it('frees a ball caught between a bumper and the plunger lane wall', () => {
    const { world, ball } = worldWithBall(5)
    ball.x = 376
    ball.y = 250
    ball.vx = 0
    ball.vy = 0
    let escaped = false
    for (let i = 0; i < 120 * 5; i++) {
      world.step(STEP)
      if (!ball.alive) break
      if (ball.x < 340 || ball.y > 400) escaped = true
    }
    expect(escaped || !ball.alive).toBe(true)
  })
})

describe('plunger with the softer table', () => {
  it('clears the arch even on the weaker automatic re-shot', () => {
    const world = new World(new RNG(4))
    const ball = world.launchBall()
    world.releasePlunger()
    // Park the ball back on the spring: the lane watchdog fires it at 0.94 power.
    ball.x = LANE.cx
    ball.y = LANE.plateY - ball.r
    ball.vx = 0
    ball.vy = 0

    let leftTheLane = false
    let highest = ball.y
    for (let i = 0; i < 120 * 3 && !leftTheLane; i++) {
      world.step(STEP)
      if (!ball.alive) break
      highest = Math.min(highest, ball.y)
      if (ball.x < LANE.innerX - 2) leftTheLane = true
    }
    expect(leftTheLane).toBe(true)
    expect(highest).toBeLessThan(LANE.mouthY)
    expect(ball.alive).toBe(true)
  })

  it('fires a full shot straight over the arch into the field', () => {
    const world = new World(new RNG(3))
    const ball = world.launchBall()
    let leftTheLane = false
    for (let i = 0; i < 240 && !leftTheLane; i++) {
      world.step(STEP)
      if (!ball.alive) break
      if (ball.x < LANE.innerX - 2) leftTheLane = true
    }
    expect(leftTheLane).toBe(true)
    expect(ball.alive).toBe(true)
  })
})

describe('table speed limits', () => {
  it('never lets a ball exceed MAX_BALL_SPEED, even off a bumper', () => {
    const { world } = worldWithBall(11)
    world.mods.maxBalls = 2
    world.addBall()
    for (let i = 0; i < 120 * 12; i++) {
      if (i % 37 === 0) world.setFlipper('left', true)
      if (i % 37 === 5) world.setFlipper('left', false)
      if (i % 43 === 0) world.setFlipper('right', true)
      if (i % 43 === 6) world.setFlipper('right', false)
      world.step(STEP)
      for (const ball of world.balls) {
        expect(Math.hypot(ball.vx, ball.vy)).toBeLessThanOrEqual(MAX_BALL_SPEED + 0.001)
      }
    }
  })
})
