import { describe, expect, it } from 'vitest'
import { createBall } from '../src/game/ball'
import {
  BALL_BASE_R,
  FIELD_CX,
  FIELD_RIGHT,
  FLIPPER_LEFT,
  FLIPPER_RIGHT,
  GATE,
  LANE,
  LANE_GATE,
  MACHINE_SLOTS,
  PATH_INFO,
  PATHS,
  PLAY,
  RAMP_LEFT,
  RAMP_RIGHT,
  SPAWN,
  WALLS,
  WALL_R,
} from '../src/game/constants'
import { GATE_DOTS } from '../src/render/tiles'
import { RNG } from '../src/game/rng'
import { World } from '../src/game/world'

const STEP = 1 / 120

function run(world: World, seconds: number): void {
  const steps = Math.round(seconds / STEP)
  for (let i = 0; i < steps; i++) world.step(STEP)
}

/** How far either side of the centre line a point sits. */
const offCentre = (x: number) => x - FIELD_CX

describe('playfield centre line', () => {
  it('is the middle of the surfaces the ball actually touches', () => {
    // left wall face (x = PLAY.left) to the lane wall's field-facing face
    expect(FIELD_RIGHT).toBe(LANE.innerX - WALL_R)
    expect(FIELD_CX).toBeCloseTo((PLAY.left + FIELD_RIGHT) / 2, 10)
    expect(FIELD_CX).toBeCloseTo(204.25, 10)
    // the two halves really are equal in width
    expect(FIELD_CX - PLAY.left).toBeCloseTo(FIELD_RIGHT - FIELD_CX, 10)
  })

  it('puts the gate and the portal on the centre line', () => {
    expect(GATE.cx).toBeCloseTo(FIELD_CX, 10)
    expect(SPAWN.x).toBeCloseTo(FIELD_CX, 10)
    // the gate opening is symmetric and stays inside the field
    expect(GATE.cx - GATE.halfW).toBeGreaterThan(PLAY.left)
    expect(GATE.cx + GATE.halfW).toBeLessThan(FIELD_RIGHT)
    // the painted gate is centred on the same line to within one dot
    expect(GATE_DOTS.cx).toBeCloseTo(FIELD_CX / 2, 0)
    expect(Math.abs(GATE_DOTS.left + GATE_DOTS.right - 2 * GATE_DOTS.cx)).toBeLessThanOrEqual(1)
  })
})

describe('mirrored lower castle', () => {
  it('gives both ramps the same length, angle and mirrored run', () => {
    const leftLen = Math.hypot(RAMP_LEFT.bx - RAMP_LEFT.ax, RAMP_LEFT.by - RAMP_LEFT.ay)
    const rightLen = Math.hypot(RAMP_RIGHT.bx - RAMP_RIGHT.ax, RAMP_RIGHT.by - RAMP_RIGHT.ay)
    expect(leftLen).toBeCloseTo(rightLen, 10)

    const leftAngle = Math.atan2(RAMP_LEFT.by - RAMP_LEFT.ay, RAMP_LEFT.bx - RAMP_LEFT.ax)
    const rightAngle = Math.atan2(
      RAMP_RIGHT.by - RAMP_RIGHT.ay,
      Math.abs(RAMP_RIGHT.bx - RAMP_RIGHT.ax),
    )
    expect(leftAngle).toBeCloseTo(rightAngle, 10)
    expect((leftAngle * 180) / Math.PI).toBeCloseTo(26.565, 2)

    // one is the other reflected through the centre line
    expect(RAMP_LEFT.ax).toBeCloseTo(PLAY.left, 10)
    expect(RAMP_RIGHT.ax).toBeCloseTo(FIELD_RIGHT, 10)
    expect(RAMP_LEFT.bx).toBeCloseTo(FIELD_CX - GATE.halfW, 10)
    expect(RAMP_RIGHT.bx).toBeCloseTo(FIELD_CX + GATE.halfW, 10)
    expect(RAMP_LEFT.ay).toBeCloseTo(RAMP_RIGHT.ay, 10)
    expect(RAMP_LEFT.by).toBeCloseTo(RAMP_RIGHT.by, 10)
  })

  it('passes each ramp exactly through its flipper pivot', () => {
    const onRamp = (
      ramp: { ax: number; ay: number; bx: number; by: number },
      pivot: { x: number; y: number },
    ) => {
      const t = (pivot.x - ramp.ax) / (ramp.bx - ramp.ax)
      return ramp.ay + (ramp.by - ramp.ay) * t
    }
    expect(onRamp(RAMP_LEFT, FLIPPER_LEFT.pivot)).toBeCloseTo(FLIPPER_LEFT.pivot.y, 6)
    expect(onRamp(RAMP_RIGHT, FLIPPER_RIGHT.pivot)).toBeCloseTo(FLIPPER_RIGHT.pivot.y, 6)
  })

  it('plants the gate posts as a mirror pair and keeps them in WALLS', () => {
    const posts = WALLS.filter((wall) => wall.ax === wall.bx && wall.ay === GATE.top)
    expect(posts.length).toBe(2)
    expect(offCentre(posts[0].ax) + offCentre(posts[1].ax)).toBeCloseTo(0, 10)
    expect(posts[0].ax).toBeCloseTo(GATE.cx - GATE.halfW, 10)
    expect(posts[1].ax).toBeCloseTo(GATE.cx + GATE.halfW, 10)
  })

  it('mirrors the two flippers: same distance, same length, tips meeting alike', () => {
    expect(offCentre(FLIPPER_LEFT.pivot.x)).toBeCloseTo(-offCentre(FLIPPER_RIGHT.pivot.x), 10)
    expect(FLIPPER_LEFT.pivot.y).toBeCloseTo(FLIPPER_RIGHT.pivot.y, 10)
    expect(FLIPPER_LEFT.length).toBe(FLIPPER_RIGHT.length)
    expect(FLIPPER_LEFT.thickness).toBe(FLIPPER_RIGHT.thickness)
    // rest and active poses are reflections of one another
    expect(FLIPPER_RIGHT.restAngle).toBeCloseTo(Math.PI - FLIPPER_LEFT.restAngle, 10)
    expect(FLIPPER_RIGHT.activeAngle).toBeCloseTo(Math.PI + Math.abs(FLIPPER_LEFT.activeAngle), 10)

    const leftTip = {
      x: FLIPPER_LEFT.pivot.x + FLIPPER_LEFT.length * Math.cos(FLIPPER_LEFT.restAngle),
      y: FLIPPER_LEFT.pivot.y + FLIPPER_LEFT.length * Math.sin(FLIPPER_LEFT.restAngle),
    }
    const rightTip = {
      x: FLIPPER_RIGHT.pivot.x + FLIPPER_RIGHT.length * Math.cos(FLIPPER_RIGHT.restAngle),
      y: FLIPPER_RIGHT.pivot.y + FLIPPER_RIGHT.length * Math.sin(FLIPPER_RIGHT.restAngle),
    }
    expect(leftTip.y).toBeCloseTo(rightTip.y, 6)
    // the drain between the tips is centred on the gate
    expect((leftTip.x + rightTip.x) / 2).toBeCloseTo(FIELD_CX, 6)
    // both tips hang over the gate opening, leaving one ball-width drain
    expect(leftTip.x).toBeGreaterThan(GATE.cx - GATE.halfW)
    expect(rightTip.x).toBeLessThan(GATE.cx + GATE.halfW)
    expect(rightTip.x - leftTip.x).toBeGreaterThan(2 * BALL_BASE_R)
  })
})

describe('mirrored walkways and sockets', () => {
  it('keeps the centre walkway on the centre line, point for point', () => {
    for (const point of PATHS[0]) {
      expect(point.x).toBeCloseTo(FIELD_CX, 10)
    }
    // the centre lane's wiggles cancel out around the line
    const sum = PATHS[0].reduce((acc, point) => acc + offCentre(point.x), 0)
    expect(sum).toBeCloseTo(0, 10)
  })

  it('mirrors the left walkway into the right one exactly', () => {
    const left = PATHS[1]
    const right = PATHS[2]
    expect(right.length).toBe(left.length)
    left.forEach((point, i) => {
      expect(right[i].y).toBeCloseTo(point.y, 10)
      expect(offCentre(right[i].x)).toBeCloseTo(-offCentre(point.x), 10)
      expect(right[i].x).toBeCloseTo(2 * FIELD_CX - point.x, 10)
    })
    // and each side lane is itself balanced around the two ends
    expect(offCentre(left[0].x)).toBeCloseTo(0, 10)
    expect(offCentre(left[left.length - 1].x)).toBeCloseTo(0, 10)
  })

  it('lays six machine sockets out as three mirrored tiers', () => {
    expect(MACHINE_SLOTS.length).toBe(6)
    const tiers = new Set(MACHINE_SLOTS.map((slot) => slot.y))
    expect(tiers.size).toBe(3)
    expect(MACHINE_SLOTS.reduce((acc, slot) => acc + offCentre(slot.x), 0)).toBeCloseTo(0, 10)

    for (const y of tiers) {
      const pair = MACHINE_SLOTS.filter((slot) => slot.y === y)
      expect(pair.length).toBe(2)
      expect(offCentre(pair[0].x)).toBeCloseTo(-offCentre(pair[1].x), 10)
      // both sockets are inside the play area, clear of the lane wall
      for (const slot of pair) {
        expect(slot.x).toBeGreaterThan(PLAY.left + 20)
        expect(slot.x).toBeLessThan(FIELD_RIGHT - 20)
      }
    }
  })

  it('keeps every walkway point inside the play area', () => {
    for (const path of PATH_INFO) {
      for (const point of path.points) {
        expect(point.x).toBeGreaterThan(PLAY.left + 10)
        expect(point.x).toBeLessThan(FIELD_RIGHT - 10)
      }
    }
  })
})

describe('lane mouth joins the field', () => {
  it('shoots a ball out of the lane and into the playfield', () => {
    const world = new World(new RNG(21))
    const ball = world.launchBall()
    let highest = ball.y
    let crossedCentre = false
    let leftTheLane = false

    for (let i = 0; i < 240; i++) {
      world.step(STEP)
      if (!ball.alive) break
      highest = Math.min(highest, ball.y)
      if (ball.x < LANE.innerX - 2) leftTheLane = true
      if (ball.x < FIELD_CX) crossedCentre = true
    }

    // Over the arch, out of the one-way mouth, and down into the left half.
    expect(leftTheLane).toBe(true)
    expect(crossedCentre).toBe(true)
    expect(highest).toBeLessThan(120)
    expect(ball.alive).toBe(true)
    expect(ball.y).toBeGreaterThan(highest)
    expect(ball.x).toBeGreaterThan(PLAY.left - 1)
    expect(ball.x).toBeLessThan(FIELD_RIGHT + 1)
  })

  it('hands a ball rolling down the right ramp to the right flipper', () => {
    const world = new World(new RNG(2))
    const ball = createBall(RAMP_RIGHT.ax - 14, RAMP_RIGHT.ay - 12, 0, 0)
    expect(ball.r).toBe(BALL_BASE_R)
    world.balls.push(ball)

    let speedAtPivot = 0
    for (let i = 0; i < 120 * 3; i++) {
      world.step(STEP)
      if (ball.x <= FLIPPER_RIGHT.pivot.x + 1) {
        speedAtPivot = Math.hypot(ball.vx, ball.vy)
        break
      }
    }
    // The mirrored twin of the left-ramp test: the right chute is just as gentle.
    expect(speedAtPivot).toBeGreaterThan(320)
    expect(speedAtPivot).toBeLessThan(560)
  })

  it('still keeps the one-way gate shut to a field ball', () => {
    const world = new World(new RNG(5))
    const ball = world.launchBall()
    world.releasePlunger()
    run(world, 0.3)
    world.drainEvents()
    ball.x = FIELD_CX
    ball.y = 300
    ball.vx = 900
    ball.vy = -120

    let deepest = 0
    for (let i = 0; i < 180; i++) {
      world.step(STEP)
      if (!ball.alive) break
      deepest = Math.max(deepest, ball.x)
    }
    expect(deepest).toBeLessThan(LANE_GATE.ax + 4)
  })
})
