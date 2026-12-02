import { describe, expect, it } from 'vitest'
import {
  GATE,
  LANE,
  LANE_GATE,
  PLUNGER_CHARGE,
  PLAY,
  RESPAWN_DELAY,
  WALL_R,
} from '../src/game/constants'
import { RNG } from '../src/game/rng'
import { World } from '../src/game/world'

const STEP = 1 / 120

function run(world: World, seconds: number): void {
  const steps = Math.round(seconds / STEP)
  for (let i = 0; i < steps; i++) world.step(STEP)
}

function fresh(seed = 3) {
  const world = new World(new RNG(seed))
  const ball = world.launchBall()
  world.releasePlunger()
  world.drainEvents()
  return { world, ball }
}

describe('plunger lane', () => {
  it('puts a new ball on the spring inside the right-hand lane', () => {
    const world = new World(new RNG(1))
    const ball = world.launchBall()

    expect(world.balls.length).toBe(1)
    expect(ball.held).toBe(true)
    expect(ball.x).toBeCloseTo(LANE.cx)
    expect(ball.y).toBeCloseTo(LANE.plateY - ball.r)
    expect(ball.x).toBeGreaterThan(LANE.innerX + WALL_R)
    expect(world.plunger.phase).toBe('charge')
  })

  it('holds the ball while the spring charges and then fires it upward', () => {
    const world = new World(new RNG(2))
    const ball = world.launchBall()
    const startY = ball.y
    world.drainEvents()

    run(world, PLUNGER_CHARGE * 0.6)
    expect(ball.held).toBe(true)
    expect(ball.y).toBeGreaterThan(startY) // pushed down with the plate
    expect(world.plunger.squash).toBeGreaterThan(0)

    run(world, PLUNGER_CHARGE + 0.05)
    expect(ball.held).toBe(false)
    expect(ball.vy).toBeLessThan(-900)
    expect(world.drainEvents().some((event) => event.type === 'launch')).toBe(true)
  })

  it('shoots the ball out of the mouth into the top-right of the field', () => {
    const world = new World(new RNG(3))
    const ball = world.launchBall()
    let leftTheLane = false
    let highest = ball.y

    for (let i = 0; i < 180; i++) {
      world.step(STEP)
      if (!ball.alive) break
      highest = Math.min(highest, ball.y)
      if (ball.x < LANE.innerX - 2) leftTheLane = true
    }

    expect(leftTheLane).toBe(true)
    expect(highest).toBeLessThan(120) // reaches the arch at the top of the lane
    expect(ball.x).toBeLessThan(LANE.innerX)
    expect(ball.x).toBeGreaterThan(PLAY.left)
    expect(ball.alive).toBe(true)
  })

  it('fires again by itself when a ball drops back into the lane', () => {
    const world = new World(new RNG(4))
    const ball = world.launchBall()
    world.releasePlunger()
    // park a dead ball right on the spring, as if it rolled back in
    ball.x = LANE.cx
    ball.y = LANE.plateY - ball.r
    ball.vx = 0
    ball.vy = 0
    world.drainEvents()

    // it bounces on the spring base for a moment, then the spring fires it
    run(world, 1.1)
    expect(ball.vy).toBeLessThan(0)
    expect(ball.held).toBe(false)
  })

  it('the one-way gate keeps a field ball out of the lane', () => {
    for (const [vx, vy] of [
      [420, 0],
      [500, 120],
      [360, -140],
    ]) {
      const { world, ball } = fresh(5)
      ball.x = 360
      ball.y = 95
      ball.vx = vx
      ball.vy = vy
      let deepest = 0
      for (let i = 0; i < 180; i++) {
        world.step(STEP)
        if (!ball.alive) break
        deepest = Math.max(deepest, ball.x)
      }
      expect(deepest).toBeLessThan(LANE_GATE.ax + 4)
    }
  })

  it('the lane wall separates the field from the lane', () => {
    const { world, ball } = fresh(6)
    ball.x = 360
    ball.y = 400
    ball.vx = 900
    ball.vy = 0
    run(world, 0.3)
    expect(ball.x).toBeLessThan(LANE.innerX - ball.r + 0.5)
    expect(ball.vx).toBeLessThan(0)
  })
})

describe('sealed lower castle', () => {
  const starts: [number, number][] = [
    [60, 600],
    [100, 640],
    [140, 660],
    [175, 680],
    [200, 690],
    [225, 690],
    [250, 690],
    [275, 680],
    [310, 660],
    [350, 630],
    [370, 610],
  ]

  it('funnels every dropped ball into the gate and nowhere else', () => {
    for (const [x, y] of starts) {
      const { world, ball } = fresh(7)
      ball.x = x
      ball.y = y
      ball.vx = 0
      ball.vy = 400

      let escaped = false
      for (let i = 0; i < 400; i++) {
        world.step(STEP)
        if (!ball.alive) break
        // below the gate line the ball must still be between the gate posts
        if (ball.y > GATE.top + 12 && Math.abs(ball.x - GATE.cx) > GATE.halfW) escaped = true
      }
      expect(escaped, `ball dropped at x=${x} left the field through the wall`).toBe(false)
      expect(ball.alive).toBe(false) // it drained through the gate
    }
  })

  it('never lets a ball past the bottom ramps even at full speed', () => {
    for (const x of [70, 110, 150, 300, 340, 375]) {
      const { world, ball } = fresh(8)
      ball.x = x
      ball.y = 480
      ball.vx = 0
      ball.vy = 1500
      let escaped = false
      for (let i = 0; i < 240; i++) {
        world.step(STEP)
        if (!ball.alive) break
        // nothing below the gate line except between the gate posts
        if (ball.y > GATE.top && Math.abs(ball.x - GATE.cx) > GATE.halfW) escaped = true
      }
      expect(escaped, `fast ball dropped at x=${x} slipped through the wall`).toBe(false)
    }
  })

  it('rests a ball that rolls back into the lane on the spring base', () => {
    const { world, ball } = fresh(10)
    ball.x = LANE.cx
    ball.y = LANE.plateY - 30
    ball.vx = 0
    ball.vy = 0
    run(world, 0.12)
    expect(ball.y).toBeLessThan(LANE.floorY)
    expect(ball.alive).toBe(true)
  })

  it('respawns on the plunger instead of the old centre launcher', () => {
    const { world, ball } = fresh(9)
    ball.y = 900
    world.step(STEP)
    expect(world.balls.length).toBe(0)

    run(world, RESPAWN_DELAY + 0.05)
    expect(world.balls.length).toBe(1)
    const respawned = world.balls[0]
    expect(respawned.held).toBe(true)
    expect(respawned.x).toBeCloseTo(LANE.cx)
  })
})
