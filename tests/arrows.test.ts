import { describe, expect, it } from 'vitest'
import {
  ARROW_BASE_DAMAGE,
  FLIPPER_ARROW_COOLDOWN,
  WALL_ARROW_COOLDOWN,
  arrowTuning,
} from '../src/game/arrows'
import { createBall } from '../src/game/ball'
import {
  BALL_BASE_DAMAGE,
  MACHINE_SLOTS,
  PATH_INFO,
  RAMP_LEFT,
  RAMP_RIGHT,
  WALLS,
} from '../src/game/constants'
import { distanceToSegment } from '../src/game/geometry'
import { ballistaProfile, machineRadius } from '../src/game/machines'
import { createMonster, monsterStats, WAVE_ONE_HP_SCALE } from '../src/game/monster'
import { RNG } from '../src/game/rng'
import { applyUpgrade, isAvailable, upgradeById, type UpgradeState } from '../src/game/upgrades'
import { buildWave } from '../src/game/waves'
import { World } from '../src/game/world'

const STEP = 1 / 120

function run(world: World, seconds: number): void {
  const steps = Math.round(seconds / STEP)
  for (let i = 0; i < steps; i++) world.step(STEP)
}

function fresh(seed = 5): World {
  return new World(new RNG(seed))
}

/** A monster parked on a lane waypoint, optionally much tougher than usual. */
function parkMonster(world: World, lane: number, pointIndex: number, hp?: number) {
  const monster = createMonster('goblin', lane, 1, PATH_INFO[lane].cum[pointIndex])
  if (hp !== undefined) {
    monster.hp = hp
    monster.maxHp = hp
  }
  world.monsters.push(monster)
  return monster
}

describe('wave 1 one-touch kills', () => {
  it('gives every wave-1 body less HP than the softest ball touch', () => {
    // rollDamage never falls below half the base damage, whatever the speed.
    const softestTouch = BALL_BASE_DAMAGE * 0.5
    expect(WAVE_ONE_HP_SCALE).toBeLessThan(1)
    for (const entry of buildWave(1, new RNG(11))) {
      const stats = monsterStats(entry.type, 1)
      expect(stats.hp, `${entry.type} wave-1 hp`).toBeLessThanOrEqual(softestTouch)
    }
  })

  it('kills a wave-1 goblin with the first touch, even at a crawl', () => {
    const world = fresh(3)
    const monster = parkMonster(world, 0, 3)
    const ball = createBall(monster.x, monster.y - 40, 0, 60)
    world.balls.push(ball)

    run(world, 0.3)

    expect(monster.alive).toBe(false)
    expect(world.kills).toBe(1)
  })
})

describe('pierce on kill', () => {
  it('keeps its line and speed through a body it just killed', () => {
    const world = fresh(7)
    const first = parkMonster(world, 1, 3, 4)
    const second = createMonster('goblin', 1, 1, PATH_INFO[1].cum[3] + 46)
    world.monsters.push(second)

    // Shoot straight down lane 1 through both bodies, in spawn order.
    const startS = PATH_INFO[1].cum[3] - 34
    const from = createMonster('goblin', 1, 1, startS)
    const ball = createBall(from.x, from.y, 0, 720)
    world.balls.push(ball)
    const vxBefore = ball.vx
    const vyBefore = ball.vy

    run(world, 0.25)

    expect(first.alive).toBe(false)
    expect(second.alive).toBe(false)
    // No ricochet: the ball is still travelling down the lane, not back up it.
    expect(ball.alive).toBe(true)
    expect(ball.vy).toBeGreaterThan(400)
    expect(Math.sign(ball.vy)).toBe(Math.sign(vyBefore))
    expect(Math.abs(ball.vx - vxBefore)).toBeLessThan(220)
    expect(world.pierceKills).toBeGreaterThanOrEqual(2)
    expect(world.slashes.length).toBeGreaterThan(0)
  })

  it('still bounces off a body that survives the hit', () => {
    const world = fresh(7)
    const tough = parkMonster(world, 1, 3, 999)
    const from = createMonster('goblin', 1, 1, PATH_INFO[1].cum[3] - 34)
    const ball = createBall(from.x, from.y, 0, 720)
    world.balls.push(ball)

    run(world, 0.2)

    expect(tough.alive).toBe(true)
    expect(tough.hp).toBeLessThan(999)
    // The live body throws the ball back up the lane.
    expect(ball.vy).toBeLessThan(0)
    expect(world.pierceKills).toBe(0)
  })
})

describe('gentle lower ramps', () => {
  const angle = (a: { ax: number; ay: number; bx: number; by: number }) =>
    (Math.atan2(Math.abs(a.by - a.ay), Math.abs(a.bx - a.ax)) * 180) / Math.PI

  it('flattens both ramps to the same 26.6 degree slope', () => {
    for (const ramp of [RAMP_LEFT, RAMP_RIGHT]) {
      const degrees = angle(ramp)
      expect(degrees).toBeGreaterThan(22)
      expect(degrees).toBeLessThan(30)
    }
    // 1:2 — the exact slope the drop-into-the-flipper tuning is built on.
    expect((RAMP_LEFT.by - RAMP_LEFT.ay) / (RAMP_LEFT.bx - RAMP_LEFT.ax)).toBeCloseTo(0.5, 6)
    expect((RAMP_RIGHT.by - RAMP_RIGHT.ay) / (RAMP_RIGHT.bx - RAMP_RIGHT.ax)).toBeCloseTo(-0.5, 6)
  })

  it('hands the ball to the flipper far slower than the old 42 degree chute', () => {
    const world = fresh(2)
    // A ball set down near the top of the left ramp, at rest.
    const ball = createBall(RAMP_LEFT.ax + 14, RAMP_LEFT.ay - 12, 0, 0)
    world.balls.push(ball)

    let speedAtPivot = 0
    for (let i = 0; i < 120 * 3; i++) {
      world.step(STEP)
      if (ball.x >= 138) {
        speedAtPivot = Math.hypot(ball.vx, ball.vy)
        break
      }
    }
    // The old chute arrived at ~660 px/s; the gentle one at ~490.
    expect(speedAtPivot).toBeGreaterThan(320)
    expect(speedAtPivot).toBeLessThan(560)
  })
})

describe('flipper shot arrows', () => {
  function ballOnFlipper(world: World) {
    const ball = createBall(0, 0, 0, 0)
    const flipper = world.flippers[0]
    const angle = flipper.angle
    const reach = flipper.radius + ball.r - 0.5
    const dirX = Math.cos(angle)
    const dirY = Math.sin(angle)
    let nx = dirY
    let ny = -dirX
    if (ny > 0) {
      nx = -nx
      ny = -ny
    }
    ball.x = flipper.pivot.x + dirX * (0.5 * flipper.length) + nx * reach
    ball.y = flipper.pivot.y + dirY * (0.5 * flipper.length) + ny * reach
    world.balls.push(ball)
    return ball
  }

  it('looses a volley at the nearest monster when the ball leaves the rubber', () => {
    const world = fresh(5)
    parkMonster(world, 0, 2, 500)
    ballOnFlipper(world)

    expect(world.arrows.length).toBe(0)
    world.setFlipper('left', true)
    run(world, 0.06)

    expect(world.arrowShots).toBeGreaterThan(0)
    expect(world.arrows.length).toBeGreaterThan(0)
    expect(world.flipperArrowCd[0]).toBeGreaterThan(0)
    expect(world.drainEvents().some((event) => event.type === 'arrow')).toBe(true)
  })

  it('holds its cooldown instead of firing every frame of the swing', () => {
    const world = fresh(5)
    parkMonster(world, 0, 2, 500)
    ballOnFlipper(world)
    world.setFlipper('left', true)
    run(world, 0.06)
    const after = world.arrowShots
    run(world, 0.2)
    expect(world.arrowShots).toBe(after)
    expect(FLIPPER_ARROW_COOLDOWN).toBeGreaterThan(0.3)
  })

  it('stays silent when there is nothing to shoot at', () => {
    const world = fresh(5)
    ballOnFlipper(world)
    world.setFlipper('left', true)
    run(world, 0.06)
    expect(world.arrowShots).toBe(0)
    expect(world.flipperArrowCd[0]).toBe(0)
  })
})

describe('wall bounce arrows', () => {
  it('fires from the stone the ball hit', () => {
    const world = fresh(6)
    parkMonster(world, 0, 4, 900)
    const ball = createBall(60, 300, -620, 0)
    world.balls.push(ball)

    run(world, 0.2)

    expect(world.arrows.length).toBeGreaterThan(0)
    expect(world.wallArrowCd).toBeGreaterThan(0)
    expect(WALL_ARROW_COOLDOWN).toBeGreaterThan(0.3)
  })

  it('does not drip arrows from a ball resting on a wall', () => {
    const world = fresh(6)
    parkMonster(world, 0, 4, 900)
    const ball = createBall(40, 300, -20, 0)
    world.balls.push(ball)
    run(world, 0.4)
    expect(world.arrowShots).toBe(0)
  })
})

describe('arrows in flight', () => {
  it('damages the first body they reach', () => {
    const world = fresh(8)
    const monster = parkMonster(world, 0, 3, 400)
    expect(world.releaseArrows(monster.x - 90, monster.y, 'wall', 1, 30, 0)).toBe(true)
    const hp = monster.hp
    run(world, 0.2)
    expect(monster.hp).toBeLessThan(hp)
  })

  it('only fires when there is a target', () => {
    const world = fresh(8)
    expect(world.releaseArrows(200, 400, 'ballista', 1, 20, 0)).toBe(false)
    expect(world.arrows.length).toBe(0)
  })

  it('passes through one extra body with a pierce arrow', () => {
    const world = fresh(9)
    const near = createMonster('goblin', 1, 1, PATH_INFO[1].cum[3])
    const far = createMonster('goblin', 1, 1, PATH_INFO[1].cum[3] + 46)
    near.hp = near.maxHp = 500
    far.hp = far.maxHp = 500
    world.monsters.push(near, far)

    const arc = PATH_INFO[1].cum[3] - 34
    const from = createMonster('goblin', 1, 1, arc)
    expect(world.releaseArrows(from.x, from.y, 'ballista', 1, 30, 1, 0)).toBe(true)
    // Aim is taken at the nearest body; the extra pierce must carry it on.
    run(world, 0.3)
    expect(near.hp).toBeLessThan(500)
    expect(far.hp).toBeLessThan(500)
  })
})

describe('ballista tower', () => {
  it('is a machine the field can hold, with its own level curve', () => {
    const world = fresh(4)
    const tower = world.installMachine('ballista')
    expect(tower).not.toBeNull()
    expect(tower!.type).toBe('ballista')
    expect(ballistaProfile(3).interval).toBeLessThan(ballistaProfile(1).interval)
    expect(ballistaProfile(3).count).toBeGreaterThan(ballistaProfile(1).count)
    expect(ballistaProfile(3).pierce).toBeGreaterThan(ballistaProfile(1).pierce)
    expect(ballistaProfile(3).damage).toBeGreaterThan(ballistaProfile(1).damage)
  })

  it('fires on its own clock, with no ball in play', () => {
    const world = fresh(4)
    // No ball at all: the tower's clock is the only thing shooting.
    world.mods.maxBalls = 0
    const tower = world.installMachine('ballista')!
    const monster = createMonster('orc', 1, 1, PATH_INFO[1].cum[4])
    monster.hp = 900
    monster.maxHp = 900
    world.monsters.push(monster)
    // Freeze the walk so the damage can only come from the tower.
    monster.speed = 0

    run(world, 0.3)
    expect(world.arrowShots).toBeGreaterThan(0)
    expect(monster.hp).toBeLessThan(900)
    expect(tower.cd).toBeGreaterThan(0)
  })

  it('waits for its interval between volleys', () => {
    const world = fresh(4)
    world.mods.maxBalls = 0
    const tower = world.installMachine('ballista')!
    const monster = createMonster('orc', 1, 1, PATH_INFO[1].cum[4])
    monster.hp = 5000
    monster.maxHp = 5000
    monster.speed = 0
    world.monsters.push(monster)

    run(world, 0.1)
    const first = world.arrowShots
    expect(first).toBe(ballistaProfile(1).count)
    run(world, ballistaProfile(1).interval * 0.6)
    expect(world.arrowShots).toBe(first)
    run(world, ballistaProfile(1).interval)
    expect(world.arrowShots).toBeGreaterThan(first)
    expect(tower.level).toBe(1)
  })

  it('does not fire into an empty lane', () => {
    const world = fresh(4)
    world.mods.maxBalls = 0
    world.installMachine('ballista')
    run(world, 0.4)
    expect(world.arrowShots).toBe(0)
  })
})

describe('arrow upgrades', () => {
  it('ships a card for every arrow knob and for the tower', () => {
    for (const id of ['arrow_volley', 'arrow_power', 'arrow_pierce', 'install_ballista', 'upgrade_ballista']) {
      expect(upgradeById(id), id).toBeDefined()
      expect(upgradeById(id)!.title.length).toBeGreaterThan(0)
    }
  })

  it('widens the volley and the punch', () => {
    const world = fresh(12)
    const state: UpgradeState = { stacks: {} }
    expect(arrowTuning(world.mods)).toEqual({
      count: 1,
      damage: ARROW_BASE_DAMAGE,
      pierce: 0,
    })
    applyUpgrade(world, state, upgradeById('arrow_volley')!)
    applyUpgrade(world, state, upgradeById('arrow_pierce')!)
    applyUpgrade(world, state, upgradeById('arrow_power')!)
    const tuning = arrowTuning(world.mods)
    expect(tuning.count).toBe(2)
    expect(tuning.pierce).toBe(1)
    expect(tuning.damage).toBeGreaterThan(ARROW_BASE_DAMAGE)
  })

  it('only offers the tower upgrade while a tower stands', () => {
    const world = fresh(12)
    const state: UpgradeState = { stacks: {} }
    expect(isAvailable(upgradeById('upgrade_ballista')!, world, state)).toBe(false)
    world.installMachine('ballista')
    expect(isAvailable(upgradeById('upgrade_ballista')!, world, state)).toBe(true)
    applyUpgrade(world, state, upgradeById('upgrade_ballista')!)
    expect(world.machines.some((m) => m.type === 'ballista' && m.level === 2)).toBe(true)
  })
})

describe('machine slots', () => {
  it('keeps every slot clear of the three walkways', () => {
    for (const slot of MACHINE_SLOTS) {
      for (const path of PATH_INFO) {
        for (let i = 1; i < path.points.length; i++) {
          const a = path.points[i - 1]
          const b = path.points[i]
          const d = distanceToSegment(slot.x, slot.y, a.x, a.y, b.x, b.y)
          expect(d, `slot ${slot.x},${slot.y}`).toBeGreaterThan(36)
        }
      }
    }
    // the widest housing a levelled machine can grow into is still off the lane
    expect(machineRadius('bumper', 3) + 9.5).toBeLessThan(41)
  })

  it('uses three tiers instead of two edge columns', () => {
    const rows = new Set(MACHINE_SLOTS.map((slot) => Math.round(slot.y / 40)))
    expect(rows.size).toBe(3)
    expect(MACHINE_SLOTS.length).toBe(6)
    // the two starting bumpers are not stacked in one column either
    expect(MACHINE_SLOTS[0].x).toBeLessThan(225)
    expect(MACHINE_SLOTS[1].x).toBeGreaterThan(225)
  })

  it('still lists the ramps in the physics wall order the art reads', () => {
    expect(WALLS[0]).toMatchObject({ ...RAMP_LEFT })
    expect(WALLS[2]).toMatchObject({ ...RAMP_RIGHT })
  })
})
