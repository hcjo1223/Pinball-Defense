import { describe, expect, it } from 'vitest'
import {
  DRAIN_PENALTY,
  FLIPPER_LEFT,
  GATE_MAX_HP,
  GRAVITY,
  H,
  MACHINE_SLOTS,
  PATH_INFO,
  PLAY,
  RESPAWN_DELAY,
} from '../src/game/constants'
import { createMonster } from '../src/game/monster'
import { RNG } from '../src/game/rng'
import { World } from '../src/game/world'

const STEP = 1 / 120

function run(world: World, seconds: number): void {
  const steps = Math.round(seconds / STEP)
  for (let i = 0; i < steps; i++) world.step(STEP)
}

function makeWorld(seed = 3) {
  const world = new World(new RNG(seed))
  const ball = world.launchBall()
  // Skip the spring charge: tests stage the ball by hand.
  world.releasePlunger()
  world.drainEvents()
  return { world, ball }
}

describe('ball physics', () => {
  it('accelerates downward under gravity', () => {
    const { world, ball } = makeWorld()
    ball.x = 225
    ball.y = 320
    ball.vx = 0
    ball.vy = 0
    run(world, 0.1)
    expect(ball.vy).toBeGreaterThan(GRAVITY * 0.09)
    expect(ball.y).toBeGreaterThan(320)
  })

  it('bounces off the left wall inward', () => {
    const { world, ball } = makeWorld()
    ball.x = PLAY.left + ball.r + 2
    ball.y = 300
    ball.vx = -700
    ball.vy = 0
    // Short window: far enough to hit the wall and come back, short enough not
    // to reach the bumper that sits further down the same side of the field.
    run(world, 0.03)
    expect(ball.vx).toBeGreaterThan(0)
    expect(ball.x).toBeGreaterThanOrEqual(PLAY.left + ball.r - 0.01)
  })

  it('bounces off the top wall without escaping', () => {
    const { world, ball } = makeWorld()
    ball.x = 225
    ball.y = PLAY.top + 40
    ball.vx = 0
    ball.vy = -1200
    run(world, 0.15)
    expect(ball.y).toBeGreaterThanOrEqual(PLAY.top + ball.r - 0.01)
    expect(world.balls.length).toBe(1)
  })

  it('launches from the gate-side launcher at a useful height', () => {
    const { world, ball } = makeWorld()
    ball.vy = -1370
    let peak = ball.y
    for (let i = 0; i < 120; i++) {
      world.step(STEP)
      peak = Math.min(peak, ball.y)
    }
    expect(peak).toBeLessThan(300)
  })

  it('keeps simulation values finite over a long session', () => {
    const { world } = makeWorld(11)
    for (let i = 0; i < 900; i++) {
      if (i % 37 === 0) world.setFlipper('left', true)
      if (i % 37 === 5) world.setFlipper('left', false)
      if (i % 41 === 0) world.setFlipper('right', true)
      if (i % 41 === 7) world.setFlipper('right', false)
      if (i % 211 === 0) world.nudge(0)
      world.step(STEP)
      for (const ball of world.balls) {
        expect(Number.isFinite(ball.x)).toBe(true)
        expect(Number.isFinite(ball.y)).toBe(true)
        expect(Number.isFinite(ball.vx)).toBe(true)
        expect(Number.isFinite(ball.vy)).toBe(true)
      }
    }
  })
})

describe('flipper collision', () => {
  it('kicks a resting ball upward when the flipper is pressed', () => {
    const { world, ball } = makeWorld()
    const flipper = world.flippers[0]
    const tip = flipper.tip
    const pivot = flipper.pivot
    const t = 0.6
    const sx = pivot.x + (tip.x - pivot.x) * t
    const sy = pivot.y + (tip.y - pivot.y) * t
    const dx = tip.x - pivot.x
    const dy = tip.y - pivot.y
    const l = Math.hypot(dx, dy)
    const nx = dy / l
    const ny = -dx / l
    const offset = ball.r + flipper.config.thickness / 2 - 1

    ball.x = sx + nx * offset
    ball.y = sy + ny * offset
    ball.vx = 0
    ball.vy = 0

    world.setFlipper('left', true)
    let minVy = Infinity
    for (let i = 0; i < 40; i++) {
      world.step(STEP)
      minVy = Math.min(minVy, ball.vy)
    }
    expect(minVy).toBeLessThan(-200)
  })

  it('does not kick when the flipper is idle', () => {
    const { world, ball } = makeWorld()
    const flipper = world.flippers[1]
    const tip = flipper.tip
    const pivot = flipper.pivot
    const t = 0.5
    const sx = pivot.x + (tip.x - pivot.x) * t
    const sy = pivot.y + (tip.y - pivot.y) * t
    const dx = tip.x - pivot.x
    const dy = tip.y - pivot.y
    const l = Math.hypot(dx, dy)
    const nx = -dy / l
    const ny = dx / l
    const offset = ball.r + flipper.config.thickness / 2 - 1
    ball.x = sx + nx * offset
    ball.y = sy + ny * offset
    ball.vx = 0
    ball.vy = 0
    let maxUp = 0
    for (let i = 0; i < 60; i++) {
      world.step(STEP)
      maxUp = Math.min(maxUp, ball.vy)
    }
    expect(flipper.active).toBe(false)
    expect(maxUp).toBeGreaterThan(-250)
  })

  it('records flipper presses as events', () => {
    const { world } = makeWorld()
    world.drainEvents()
    world.setFlipper('right', true)
    const events = world.drainEvents()
    expect(events.some((e) => e.type === 'flipper' && e.value === 1)).toBe(true)
    expect(world.flippers[1].active).toBe(true)
  })
})

describe('flipper hitbox', () => {
  it('uses the thicker rubber and the longer paddle', () => {
    const { world } = makeWorld()
    for (const flipper of world.flippers) {
      expect(flipper.radius).toBeCloseTo(FLIPPER_LEFT.thickness / 2)
      expect(flipper.length).toBeCloseTo(FLIPPER_LEFT.length)
      expect(flipper.config.thickness).toBe(15)
    }
  })

  /**
   * Ball parked straight out from the tip along the arm, `gap` beyond the
   * rubber. The arm is left one frame short of its raised angle.
   */
  function grazeAtTip(press: boolean, steps = 4): number {
    const { world, ball } = makeWorld()
    const flipper = world.flippers[0]
    const raised = flipper.config.activeAngle
    const dirX = Math.cos(raised)
    const dirY = Math.sin(raised)
    const gap = flipper.radius + ball.r + 0.8
    ball.x = flipper.pivot.x + dirX * (flipper.length + gap)
    ball.y = flipper.pivot.y + dirY * (flipper.length + gap)
    ball.vx = 0
    ball.vy = 0

    flipper.angle = raised + 0.06
    flipper.active = press

    let highest = 0
    for (let i = 0; i < steps; i++) {
      world.step(STEP)
      highest = Math.min(highest, ball.vy)
    }
    return highest
  }

  it('catches a graze at the tip while the flipper is swinging', () => {
    // The ball sits 0.8 px beyond the rubber: only the swing's padded capsule
    // reaches it, and that is exactly the near miss the player feels.
    expect(grazeAtTip(true)).toBeLessThan(-200)
  })

  it('does not reach the same graze without a swing', () => {
    // Same spot, flipper on its way back down: no pad, no kick, gravity only.
    expect(grazeAtTip(false)).toBeGreaterThan(-50)
  })
})

describe('drain and respawn', () => {
  it('costs the ball but no gate HP, resets the combo and relaunches', () => {
    expect(DRAIN_PENALTY).toBe(0)
    const { world, ball } = makeWorld()
    world.combo = 6
    world.comboTimer = 3
    const before = world.gate.hp
    // The launch's own shake is still decaying; the drain must not add to it.
    const shakeBefore = world.shake
    ball.y = H + 100
    world.step(STEP)

    expect(world.balls.length).toBe(0)
    // A drain is completely free: no gate damage and no hit feedback.
    expect(world.gate.hp).toBe(before)
    expect(world.gate.flash).toBe(0)
    expect(world.shake).toBeLessThanOrEqual(shakeBefore)
    expect(world.popups.length).toBe(0)
    // The loss is still heard, and the next ball is still queued.
    expect(world.drainEvents().some((e) => e.type === 'drain' && e.value === 0)).toBe(true)
    expect(world.combo).toBe(0)

    run(world, RESPAWN_DELAY + 0.15)
    expect(world.balls.length).toBe(1)
    expect(world.gate.hp).toBe(before)
  })

  it('does not respawn while another ball is still in play', () => {
    const { world, ball } = makeWorld()
    world.addBall()
    expect(world.balls.length).toBe(2)
    const shakeBefore = world.shake
    ball.y = H + 100
    run(world, RESPAWN_DELAY + 0.2)
    expect(world.balls.length).toBe(1)
    // Losing one ball of a multiball costs the gate nothing either: the player
    // keeps a ball, the field stays alive, and the gate keeps its HP.
    expect(world.gate.hp).toBe(GATE_MAX_HP)
    expect(world.gate.flash).toBe(0)
    expect(world.shake).toBeLessThanOrEqual(shakeBefore)
  })
})

describe('monsters', () => {
  it('takes damage, knockback and combo from a ball hit', () => {
    const { world, ball } = makeWorld()
    const monster = createMonster('goblin', 0, 1, 300)
    world.monsters.push(monster)

    ball.x = monster.x - 28
    ball.y = monster.y
    ball.vx = 900
    ball.vy = 0

    run(world, 0.08)

    expect(monster.hp).toBeLessThan(monster.maxHp)
    expect(world.combo).toBeGreaterThan(0)
    expect(world.popups.length).toBeGreaterThan(0)
  })

  it('dies and scores when damage exceeds hp', () => {
    const { world } = makeWorld()
    const monster = createMonster('orc', 0, 1, 200)
    world.monsters.push(monster)
    const scoreBefore = world.score
    world.hitMonster(monster, 100000, 0, -1, 800)

    expect(monster.alive).toBe(false)
    expect(world.kills).toBe(1)
    expect(world.score).toBeGreaterThan(scoreBefore)
    world.step(STEP)
    expect(world.monsters.length).toBe(0)
  })

  it('damages the gate when it reaches the bottom', () => {
    const world = new World(new RNG(9))
    const ball = world.launchBall()
    ball.x = 225
    ball.y = 120
    ball.vx = 0
    ball.vy = 0
    const monster = createMonster('orc', 0, 1, PATH_INFO[0].total - 2)
    world.monsters.push(monster)
    const before = world.gate.hp
    const damage = monster.damage

    run(world, 0.4)
    expect(world.monsters.length).toBe(0)
    expect(world.gate.hp).toBe(before - damage)
  })

  it('burns down over time when set on fire', () => {
    const { world } = makeWorld()
    const monster = createMonster('orc', 0, 1, 200)
    world.monsters.push(monster)
    monster.burnT = 2.5
    world.mods.fireLevel = 1
    const hp = monster.hp
    run(world, 0.5)
    expect(monster.hp).toBeLessThan(hp)
  })

  it('damages nearby monsters when a bumper is struck', () => {
    const { world, ball } = makeWorld()
    const bumper = world.installMachine('bumper', 4)!
    expect(bumper.x).toBeCloseTo(MACHINE_SLOTS[4].x)
    const monster = createMonster('orc', 1, 1, PATH_INFO[1].cum[5])
    world.monsters.push(monster)

    ball.x = bumper.x
    ball.y = bumper.y - 80
    ball.vx = 0
    ball.vy = 600

    run(world, 0.18)
    expect(monster.hp).toBeLessThan(monster.maxHp)
  })
})

describe('field machines', () => {
  it('starts with two bumpers in the first slots', () => {
    const world = new World(new RNG(1))
    expect(world.machines.length).toBe(2)
    expect(world.machines.every((m) => m.type === 'bumper')).toBe(true)
    expect(world.freeSlotCount).toBe(4)
  })

  it('installs into free slots and refuses when full', () => {
    const world = new World(new RNG(1))
    const coil = world.installMachine('coil')
    expect(coil).not.toBeNull()
    expect(world.machines.length).toBe(3)
    world.installMachine('furnace')
    world.installMachine('accelerator')
    world.installMachine('bumper')
    expect(world.freeSlotCount).toBe(0)
    expect(world.installMachine('coil')).toBeNull()
  })

  it('the furnace lights the ball on fire', () => {
    const world = new World(new RNG(2))
    const furnace = world.installMachine('furnace')!
    const ball = world.launchBall()
    world.releasePlunger()
    ball.x = furnace.x
    ball.y = furnace.y - 20
    ball.vx = 0
    ball.vy = 0
    run(world, 0.05)
    expect(ball.fireT).toBeGreaterThan(0)
    expect(world.isFlaming(ball)).toBe(true)
  })
})

describe('nudge', () => {
  it('has a cooldown', () => {
    const { world } = makeWorld()
    expect(world.nudge(0)).toBe(true)
    expect(world.nudgeCd).toBeGreaterThan(0)
    expect(world.nudge(0)).toBe(false)
  })

  it('pushes balls sideways', () => {
    const { world, ball } = makeWorld()
    ball.x = 225
    ball.y = 400
    ball.vx = 0
    ball.vy = 0
    world.nudge(1)
    expect(ball.vx).toBeGreaterThan(0)
  })
})
