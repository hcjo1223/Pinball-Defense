import { describe, expect, it } from 'vitest'
import { createBall } from '../src/game/ball'
import {
  BALL_BASE_DAMAGE,
  BALL_BASE_R,
  DRAIN_PENALTY,
  DRAIN_PENALTY_MULTIBALL,
  GATE,
  H,
  LANE,
  MAX_BALL_SPEED,
  MULTIBALL_RESPAWN_DELAY,
  PATH_INFO,
  RESPAWN_DELAY,
  WALLS,
} from '../src/game/constants'
import { distanceToSegment } from '../src/game/geometry'
import { monsterStats, type MonsterType } from '../src/game/monster'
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

/** Highest upward speed the ball picks up from one swing (px/s, positive). */
function swingAt(side: 'left' | 'right', u: number): number {
  const { world } = worldWithBall()
  const ball = placeOnFlipper(world, side, u)
  world.setFlipper(side, true)
  let minVy = 0
  for (let i = 0; i < 60; i++) {
    world.step(STEP)
    minVy = Math.min(minVy, ball.vy)
  }
  return -minVy
}

describe('flipper contact curve', () => {
  it('drives the ball hardest off the outer tip (the lever)', () => {
    for (const side of ['left', 'right'] as const) {
      const tip = swingAt(side, 0.9)
      const middle = swingAt(side, 0.5)
      const inner = swingAt(side, 0.15)
      expect(tip, `${side} flipper tip beats the middle`).toBeGreaterThan(middle)
      expect(middle, `${side} flipper middle beats the pivot end`).toBeGreaterThan(inner)
    }
  })

  it('sends a tip shot out near the table speed limit', () => {
    for (const side of ['left', 'right'] as const) {
      const tip = swingAt(side, 0.9)
      expect(tip, `${side} flipper tip`).toBeGreaterThan(1100)
      expect(tip, `${side} flipper tip stays on the table`).toBeLessThanOrEqual(MAX_BALL_SPEED)
    }
  })

  it('keeps the middle in the comfortable aiming band', () => {
    for (const side of ['left', 'right'] as const) {
      const middle = swingAt(side, 0.5)
      expect(middle, `${side} flipper middle`).toBeGreaterThan(820)
      expect(middle, `${side} flipper middle`).toBeLessThan(1060)
    }
  })

  it('only nudges the ball out of the pivot end', () => {
    for (const side of ['left', 'right'] as const) {
      const inner = swingAt(side, 0.15)
      expect(inner, `${side} flipper pivot end`).toBeGreaterThan(480)
      expect(inner, `${side} flipper pivot end`).toBeLessThan(720)
    }
  })

  it('adds the swing kick once, not once per frame of the sweep', () => {
    // The flipper keeps rotating through the ball for several frames. When the
    // impulse was re-applied each frame, every hit from u ≈ 0.3 outward stacked
    // up to the speed cap (1270) and the contact position stopped mattering.
    const sweep = swingAt('left', 0.3)
    expect(sweep).toBeLessThan(950)
    expect(sweep).toBeGreaterThan(700)
  })

  it('kicks again on the next swing', () => {
    const { world } = worldWithBall()
    const ball = placeOnFlipper(world, 'left', 0.5)
    world.setFlipper('left', true)
    for (let i = 0; i < 20; i++) world.step(STEP)
    world.setFlipper('left', false)
    for (let i = 0; i < 60; i++) world.step(STEP)

    // Back down on the face, then a fresh press: the new swing kicks again.
    placeOnFlipper(world, 'left', 0.5)
    world.setFlipper('left', true)
    let minVy = 0
    for (let i = 0; i < 60; i++) {
      world.step(STEP)
      minVy = Math.min(minVy, ball.vy)
    }
    expect(minVy).toBeLessThan(-700)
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

describe('flipper geometry at the gate', () => {
  it('rests flush against the lower ramp, so no ball squeezes through', () => {
    const { world } = worldWithBall()
    const ramps = [WALLS[0], WALLS[2]]
    ramps.forEach((wall, index) => {
      const flipper = world.flippers[index]
      const tip = flipper.tip
      // The ramp's centreline runs straight into the pivot.
      const pivotOff = distanceToSegment(
        flipper.pivot.x,
        flipper.pivot.y,
        wall.ax,
        wall.ay,
        wall.bx,
        wall.by,
      )
      expect(pivotOff, `ramp ${index} at the pivot`).toBeLessThan(1)

      // Where the ramp ends at the gate post, the paddle still overlaps it:
      // there is no ball-wide slit between wall and rubber.
      const mouth = distanceToSegment(
        wall.bx,
        wall.by,
        flipper.pivot.x,
        flipper.pivot.y,
        tip.x,
        tip.y,
      )
      expect(mouth, `ramp ${index} gap at the post`).toBeLessThan(wall.r + flipper.radius)
      expect(mouth, `ramp ${index} not buried in the post`).toBeGreaterThan(0)
    })
  })

  it('leaves a drain gap between the tips that one ball can fall through', () => {
    const { world } = worldWithBall()
    const [left, right] = world.flippers
    const clear = Math.abs(right.tip.x - left.tip.x) - 2 * left.radius
    expect(clear).toBeGreaterThan(2 * BALL_BASE_R)
    expect(clear).toBeLessThan(2 * BALL_BASE_R * 2)
    // both tips sit level with each other in front of the gate
    expect(right.tip.y).toBeCloseTo(left.tip.y, 5)
  })
})

describe('monster march speed', () => {
  /** March speeds of the first pass, before the "enemies too fast" pass. */
  const FIRST_PASS: Partial<Record<MonsterType, number>> = {
    goblin: 36,
    scout: 74,
    orc: 22,
    boss: 15,
  }
  const types = Object.keys(FIRST_PASS) as MonsterType[]

  it('walks every unit about a third slower than the first pass', () => {
    for (const type of types) {
      const baseline = FIRST_PASS[type]!
      const ratio = monsterStats(type, 1).speed / baseline
      expect(ratio, `${type} speed vs first pass`).toBeGreaterThanOrEqual(0.62)
      expect(ratio, `${type} speed vs first pass`).toBeLessThanOrEqual(0.7)
    }
  })

  it('leaves at least 12 seconds of lane to cross, even for a scout', () => {
    const laneLength = PATH_INFO[0].total
    for (const type of types) {
      const seconds = laneLength / monsterStats(type, 1).speed
      expect(seconds, `${type} walk time`).toBeGreaterThan(12)
    }
  })

  it('keeps the wave speed ramp gentle', () => {
    for (const type of types) {
      const first = monsterStats(type, 1).speed
      const tenth = monsterStats(type, 10).speed
      expect(tenth, `${type} still ramps`).toBeGreaterThan(first)
      expect(tenth / first, `${type} wave-10 ramp`).toBeLessThan(1.25)
    }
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
    const shakeBefore = world.shake

    world.balls[0].x = GATE.cx
    world.balls[0].y = H + 80
    run(world, 0.05)
    expect(permanent(world)).toBe(1)
    // One ball lost out of a multiball leaves the gate completely untouched.
    expect(world.gate.hp).toBe(gateBefore)
    expect(world.gate.flash).toBe(0)
    expect(world.shake).toBeLessThanOrEqual(shakeBefore)

    run(world, MULTIBALL_RESPAWN_DELAY + 0.2)
    expect(permanent(world)).toBe(2)
    expect(world.gate.hp).toBe(gateBefore)
  })

  it('rebuilds the whole set after every ball drains, costing the gate nothing', () => {
    const { world } = multiballWorld()
    const gateBefore = world.gate.hp
    const shakeBefore = world.shake
    for (const ball of world.balls) {
      ball.x = GATE.cx
      ball.y = H + 80
    }
    run(world, 0.05)
    expect(world.balls.length).toBe(0)
    expect(world.gate.hp).toBe(gateBefore)
    expect(world.gate.flash).toBe(0)
    expect(world.shake).toBeLessThanOrEqual(shakeBefore)

    run(world, RESPAWN_DELAY + MULTIBALL_RESPAWN_DELAY + 0.5)
    expect(permanent(world)).toBe(2)
    // A wipe no longer charges the gate at all.
    expect(world.gate.hp).toBe(gateBefore)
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

describe('zero drain penalty with multiball', () => {
  const permanent = (world: World) => world.balls.filter((b) => b.ttl === 0).length

  function twoBalls(seed = 9) {
    const { world } = worldWithBall(seed)
    world.mods.maxBalls = 2
    world.addBall()
    return world
  }

  it('keeps both drain penalties at zero', () => {
    expect(DRAIN_PENALTY).toBe(0)
    expect(DRAIN_PENALTY_MULTIBALL).toBe(0)
  })

  it('costs nothing when a ball drains but another stays', () => {
    const world = twoBalls()
    const before = world.gate.hp
    const shakeBefore = world.shake
    world.balls[0].y = H + 80
    run(world, 0.05)
    expect(permanent(world)).toBe(1)
    expect(world.gate.hp).toBe(before)
    expect(world.gate.flash).toBe(0)
    expect(world.shake).toBeLessThanOrEqual(shakeBefore)
    // The loss is still announced for the sound, with zero damage attached.
    expect(world.drainEvents().some((e) => e.type === 'drain' && e.value === 0)).toBe(true)
  })

  it('costs nothing on the last permanent ball', () => {
    const world = twoBalls()
    const before = world.gate.hp
    const shakeBefore = world.shake
    for (const ball of world.balls) ball.y = H + 80
    run(world, 0.05)
    expect(permanent(world)).toBe(0)
    // Wiping a multiball in one frame is still a free drain.
    expect(world.gate.hp).toBe(before)
    expect(world.gate.flash).toBe(0)
    expect(world.shake).toBeLessThanOrEqual(shakeBefore)
    expect(world.popups.length).toBe(0)
  })

  it('costs nothing when the last permanent ball drains and a temp ball is still flying', () => {
    const world = twoBalls()
    const before = world.gate.hp
    const temp = createBall(225, 420, 0, 0, world.ballRadius)
    temp.ttl = 5
    world.balls.push(temp)
    for (const ball of world.balls) if (ball.ttl === 0) ball.y = H + 80
    run(world, 0.05)
    expect(permanent(world)).toBe(0)
    expect(world.gate.hp).toBe(before)
  })

  it('never charges the gate for a temporary ball leaving the field', () => {
    const { world } = worldWithBall(9)
    const before = world.gate.hp
    const temp = createBall(225, 420, 0, 0, world.ballRadius)
    temp.ttl = 0.3
    world.balls.push(temp)
    run(world, 0.5)
    expect(world.balls.includes(temp)).toBe(false)
    expect(world.gate.hp).toBe(before)

    const dropped = createBall(225, 420, 0, 0, world.ballRadius)
    dropped.ttl = 4
    dropped.y = H + 80
    world.balls.push(dropped)
    run(world, 0.05)
    expect(world.gate.hp).toBe(before)
  })
})

describe('balance pack numbers', () => {
  it('hits harder with the base ball', () => {
    const { world } = worldWithBall(3)
    const ball = world.balls[0]
    // 575 px/s is a neutral speed factor (base damage * 1.0).
    expect(BALL_BASE_DAMAGE).toBe(15)
    expect(world.rollDamage(ball, 575)).toBeCloseTo(15, 5)
  })

  it('raises monster HP by 13% a wave instead of 17%', () => {
    const goblin = monsterStats('goblin', 5)
    expect(goblin.hp).toBe(Math.round(20 * (1 + 4 * 0.13)))
    expect(goblin.hp).toBe(30)
    const orc = monsterStats('orc', 10)
    expect(orc.hp).toBe(Math.round(72 * (1 + 9 * 0.13)))
    expect(orc.hp).toBe(156)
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
