import { describe, expect, it } from 'vitest'
import { createBall } from '../src/game/ball'
import { MACHINE_SLOTS, PATH_INFO } from '../src/game/constants'
import {
  acceleratorProfile,
  bumperProfile,
  clampLevel,
  coilProfile,
  createMachine,
  furnaceProfile,
  hasUpgradeTarget,
  levelUpMachine,
  MACHINE_MAX_LEVEL,
  machineRadius,
  machineSynergy,
} from '../src/game/machines'
import { createMonster } from '../src/game/monster'
import { RNG } from '../src/game/rng'
import { applyUpgrade, isAvailable, rollUpgrades, synergyList, upgradeById } from '../src/game/upgrades'
import type { UpgradeState } from '../src/game/upgrades'
import { World } from '../src/game/world'

// Field geometry the tests lean on: the two starting bumpers sit at
// (86,200) and (330,200); the first free slot is (92,392). Lane 1 runs
// (225,104) → (186,156) → (148,232) → (140,344) → (144,452) → (168,556) …
const SLOT_COIL = { x: 92, y: 392 }
const LANE1 = PATH_INFO[1]

function near(x: number, y: number, lanePointX: number, lanePointY: number): number {
  return Math.hypot(lanePointX - x, lanePointY - y)
}

/** A monster parked on lane 1 at a waypoint, tough enough to survive a zap. */
function parkMonster(world: World, pointIndex: number, hp = 999) {
  const monster = createMonster('goblin', 1, 1, LANE1.cum[pointIndex])
  monster.hp = hp
  monster.maxHp = hp
  world.monsters.push(monster)
  return monster
}

function dropBall(world: World, x: number, y: number, vx = 0, vy = 0) {
  const ball = createBall(x, y, vx, vy)
  world.balls.push(ball)
  return ball
}

function freshWorld(seed = 42): World {
  return new World(new RNG(seed))
}

describe('machine level tables', () => {
  it('clamps any level into 1..3', () => {
    expect(clampLevel(0)).toBe(1)
    expect(clampLevel(1)).toBe(1)
    expect(clampLevel(2.4)).toBe(2)
    expect(clampLevel(3)).toBe(3)
    expect(clampLevel(9)).toBe(3)
    expect(clampLevel(Number.NaN)).toBe(1)
  })

  it('gives the bumper a wider, harder and doubled pulse as it levels', () => {
    expect(bumperProfile(1)).toEqual({ radiusScale: 1, damageScale: 1, knockScale: 1, followUp: 0 })
    expect(bumperProfile(2).radiusScale).toBeCloseTo(1.25)
    expect(bumperProfile(2).damageScale).toBeCloseTo(1.5)
    expect(bumperProfile(3).damageScale).toBeCloseTo(2.2)
    expect(bumperProfile(3).followUp).toBeGreaterThan(0)
  })

  it('grows the coil chain to 2 / 4 / 7 targets and stuns at Lv.3', () => {
    expect(coilProfile(1).targets).toBe(2)
    expect(coilProfile(2).targets).toBe(4)
    expect(coilProfile(3).targets).toBe(7)
    expect(coilProfile(1).stun).toBe(0)
    expect(coilProfile(3).stun).toBeCloseTo(0.25)
    expect(coilProfile(3).damage).toBeGreaterThan(coilProfile(1).damage)
  })

  it('lengthens the furnace flame and adds a self-fired wave from Lv.2', () => {
    expect(furnaceProfile(1).fireSeconds).toBe(6)
    expect(furnaceProfile(2).fireSeconds).toBe(9)
    expect(furnaceProfile(3).fireSeconds).toBe(12)
    expect(furnaceProfile(1).waveEvery).toBe(0)
    expect(furnaceProfile(2).waveEvery).toBe(3)
    expect(furnaceProfile(3).waveEvery).toBe(2)
    expect(furnaceProfile(3).waveRadius).toBeGreaterThan(furnaceProfile(2).waveRadius)
  })

  it('raises the accelerator boost and hands out a pierce buff from Lv.2', () => {
    expect(acceleratorProfile(1).boost).toBeCloseTo(1.25)
    expect(acceleratorProfile(2).boost).toBeCloseTo(1.45)
    expect(acceleratorProfile(3).boost).toBeCloseTo(1.7)
    expect(acceleratorProfile(1).pierce).toBe(0)
    expect(acceleratorProfile(2).pierce).toBe(3)
    expect(acceleratorProfile(3).pierceKnock).toBeGreaterThan(acceleratorProfile(2).pierceKnock)
  })

  it('grows the housing by 2 units per level', () => {
    const lv1 = createMachine('bumper', 0, 0, 1)
    const lv3 = createMachine('bumper', 0, 0, 3)
    expect(lv3.r - lv1.r).toBe(4)
    expect(machineRadius('coil', 2)).toBe(machineRadius('coil', 1) + 2)
  })
})

describe('levelling helpers', () => {
  it('builds the lowest machine of a type first and stops at Lv.3', () => {
    const machines = [createMachine('bumper', 84, 306), createMachine('bumper', 350, 306)]
    expect(levelUpMachine(machines, 'bumper')!.level).toBe(2)
    expect(machines.filter((m) => m.level === 2)).toHaveLength(1)
    expect(levelUpMachine(machines, 'bumper')!.level).toBe(2)
    expect(machines.every((m) => m.level === 2)).toBe(true)
    expect(levelUpMachine(machines, 'bumper')!.level).toBe(3)
    expect(machines.filter((m) => m.level === 3)).toHaveLength(1)
    expect(hasUpgradeTarget(machines, 'bumper')).toBe(true)
    expect(levelUpMachine(machines, 'bumper')!.level).toBe(3)
    expect(hasUpgradeTarget(machines, 'bumper')).toBe(false)
    expect(levelUpMachine(machines, 'bumper')).toBeNull()
  })

  it('refuses to level a type that is not on the field', () => {
    const machines = [createMachine('bumper', 84, 306)]
    expect(levelUpMachine(machines, 'coil')).toBeNull()
    expect(hasUpgradeTarget(machines, 'furnace')).toBe(false)
  })

  it('keeps the level tag off Lv.1 machines and shows the highest level per type', () => {
    const machines = [
      createMachine('bumper', 84, 306, 2),
      createMachine('coil', 350, 306, 3),
      createMachine('furnace', 84, 468, 1),
      createMachine('bumper', 350, 468, 3),
    ]
    const tags = machineSynergy(machines)
    expect(tags.map((t) => t.type)).toEqual(['bumper', 'coil'])
    expect(tags[0].level).toBe(3)
    expect(tags[0].title).toBe('범퍼')
    expect(tags[1].id).toBe('machine_coil')
    expect(machineSynergy([createMachine('furnace', 0, 0, 1)])).toEqual([])
  })

  it('never lets a machine pass Lv.3', () => {
    const world = freshWorld()
    for (let i = 0; i < 10; i++) world.upgradeMachine('bumper')
    for (const machine of world.machines) {
      expect(machine.level).toBeLessThanOrEqual(MACHINE_MAX_LEVEL)
    }
  })
})

describe('machine upgrade cards', () => {
  it('ships one Lv.2~3 card per machine type', () => {
    expect(upgradeById('upgrade_bumper')?.title).toBe('슈퍼 범퍼')
    expect(upgradeById('upgrade_coil')?.title).toBe('고전압 코일')
    expect(upgradeById('upgrade_furnace')?.title).toBe('지옥불 화로')
    expect(upgradeById('upgrade_accelerator')?.title).toBe('하이퍼 가속기')
  })

  it('only appears while that machine type stands on the field', () => {
    const world = freshWorld()
    const state = { stacks: {} }
    expect(isAvailable(upgradeById('upgrade_bumper')!, world, state)).toBe(true)
    expect(isAvailable(upgradeById('upgrade_coil')!, world, state)).toBe(false)
    world.installMachine('coil')
    expect(isAvailable(upgradeById('upgrade_coil')!, world, state)).toBe(true)
  })

  it('disappears once every machine of that type is maxed', () => {
    const world = freshWorld()
    const state = { stacks: {} }
    const card = upgradeById('upgrade_bumper')!
    for (let i = 0; i < 4; i++) applyUpgrade(world, state, card)
    expect(world.machines.every((m) => m.level === 3)).toBe(true)
    expect(isAvailable(card, world, state)).toBe(false)
  })

  it('never lands in a draft when the machine is already maxed', () => {
    const world = freshWorld()
    const state = { stacks: {} }
    for (let i = 0; i < 4; i++) applyUpgrade(world, state, upgradeById('upgrade_bumper')!)
    const offers = rollUpgrades(world, state, new RNG(3), 99)
    expect(offers.some((card) => card.id === 'upgrade_bumper')).toBe(false)
  })

  it('raises the machine level, stacks the card, and stays out of the synergy list', () => {
    const world = freshWorld()
    const state: UpgradeState = { stacks: {} }
    applyUpgrade(world, state, upgradeById('upgrade_bumper')!)
    expect(state.stacks.upgrade_bumper).toBe(1)
    expect(world.machines.some((m) => m.level === 2)).toBe(true)
    expect(synergyList(state).map((entry) => entry.id)).not.toContain('upgrade_bumper')
  })
})

describe('machine levels on the field', () => {
  it('reports the level-up with a popup and an event', () => {
    const world = freshWorld()
    const machine = world.upgradeMachine('bumper')
    expect(machine?.level).toBe(2)
    expect(machine?.flash).toBe(1)
    const events = world.drainEvents()
    expect(events.some((event) => event.type === 'upgrade' && event.value === 2)).toBe(true)
    expect(world.popups.some((popup) => popup.text.includes('Lv.2'))).toBe(true)
    expect(world.upgradeMachine('furnace')).toBeNull()
  })

  it('lets the Lv.2 bumper shockwave reach further than Lv.1', () => {
    const lv1 = freshWorld()
    const farOnLv1 = parkMonster(lv1, 1) // 109 units from the bumper: outside Lv.1's 90
    dropBall(lv1, MACHINE_SLOTS[0].x, 200)
    lv1.step(1 / 120)
    expect(farOnLv1.hp).toBe(999)

    const lv2 = freshWorld()
    lv2.upgradeMachine('bumper')
    const farOnLv2 = parkMonster(lv2, 1)
    dropBall(lv2, MACHINE_SLOTS[0].x, 200)
    lv2.step(1 / 120)
    expect(farOnLv2.hp).toBeCloseTo(999 - 9 * 1.5, 3)
  })

  it('lands a second shockwave at Lv.3', () => {
    const world = freshWorld()
    for (let i = 0; i < 3; i++) world.upgradeMachine('bumper')
    const top = world.machines.find((m) => m.level === 3)!
    expect(top.x).toBe(MACHINE_SLOTS[0].x)
    const monster = parkMonster(world, 2) // 70 units away: inside every level
    dropBall(world, MACHINE_SLOTS[0].x, 200)
    world.step(1 / 120)
    expect(monster.hp).toBeCloseTo(999 - 9 * 2.2, 3)
    expect(top.pulse).toBeGreaterThan(0)

    // the follow-up pulse fires on its own once the ball is gone
    world.balls.length = 0
    for (let i = 0; i < 30; i++) world.step(1 / 120)
    expect(top.pulse).toBe(0)
    expect(monster.hp).toBeCloseTo(999 - 9 * 2.2 * 1.6, 3)
  })

  it('chains the coil to 2 / 4 / 7 monsters', () => {
    const counts: number[] = []
    for (const level of [1, 2, 3]) {
      const world = freshWorld(7)
      const machine = world.installMachine('coil')!
      for (let i = 1; i < level; i++) world.upgradeMachine('coil')
      expect(machine.level).toBe(level)
      const crowd = Array.from({ length: 8 }, () => parkMonster(world, 4))
      dropBall(world, SLOT_COIL.x, SLOT_COIL.y)
      world.step(1 / 120)
      counts.push(crowd.filter((monster) => monster.hp < 999).length)
      expect(near(SLOT_COIL.x, SLOT_COIL.y, 144, 452)).toBeLessThan(220)
    }
    expect(counts).toEqual([2, 4, 7])
  })

  it('stuns what a Lv.3 coil hits', () => {
    const world = freshWorld(7)
    world.installMachine('coil')
    world.upgradeMachine('coil')
    world.upgradeMachine('coil')
    const monster = parkMonster(world, 4)
    dropBall(world, SLOT_COIL.x, SLOT_COIL.y)
    world.step(1 / 120)
    expect(monster.stun).toBeGreaterThanOrEqual(0.24)
  })

  it('burns the ball longer in a levelled furnace', () => {
    const seconds: number[] = []
    for (const level of [1, 2, 3]) {
      const world = freshWorld(11)
      world.installMachine('furnace')
      for (let i = 1; i < level; i++) world.upgradeMachine('furnace')
      const ball = dropBall(world, SLOT_COIL.x, SLOT_COIL.y)
      world.step(1 / 120)
      seconds.push(ball.fireT)
    }
    expect(seconds).toEqual([6, 9, 12])
  })

  it('fires a flame wave from a Lv.2 furnace and resets its clock', () => {
    const world = freshWorld(11)
    const furnace = world.installMachine('furnace')!
    world.upgradeMachine('furnace')
    expect(furnace.waveT).toBe(0)
    const monster = parkMonster(world, 4) // 62 units from the furnace
    world.step(1 / 120)
    expect(monster.hp).toBeCloseTo(999 - furnaceProfile(2).waveDamage, 3)
    expect(monster.burnT).toBeGreaterThan(0)
    expect(furnace.waveT).toBeCloseTo(furnaceProfile(2).waveEvery, 3)
    expect(world.drainEvents().some((event) => event.type === 'furnace')).toBe(true)
  })

  it('scales the furnace aura damage with its level', () => {
    expect(furnaceProfile(1).auraDps).toBe(12)
    expect(furnaceProfile(2).auraDps).toBe(16)
    expect(furnaceProfile(3).auraDps).toBe(20)
  })

  it('hands a piercing shockwave from a Lv.2 accelerator', () => {
    const world = freshWorld(5)
    const gate = world.installMachine('accelerator')!
    const lv1Ball = dropBall(world, gate.x, gate.y, 300, 0)
    world.step(1 / 120)
    expect(lv1Ball.pierceT).toBe(0)
    expect(Math.hypot(lv1Ball.vx, lv1Ball.vy)).toBeCloseTo(1100, 0)

    world.upgradeMachine('accelerator')
    world.balls.length = 0
    gate.cd = 0
    const lv2Ball = dropBall(world, gate.x, gate.y, 300, 0)
    world.step(1 / 120)
    expect(lv2Ball.pierceT).toBe(3)
    expect(lv2Ball.pierceKnock).toBeCloseTo(3.2)
  })

  it('passes a piercing ball through a monster instead of bouncing it back', () => {
    const plain = freshWorld(13)
    const plainMonster = parkMonster(plain, 4)
    const plainBall = dropBall(plain, PATH_INFO[1].points[4].x - 23, 452, 500, 0)
    plain.step(1 / 120)
    expect(plainBall.vx).toBeLessThan(0)
    expect(plainMonster.hp).toBeLessThan(999)

    const piercing = freshWorld(13)
    const piercedMonster = parkMonster(piercing, 4)
    const piercedBall = dropBall(piercing, PATH_INFO[1].points[4].x - 23, 452, 500, 0)
    piercedBall.pierceT = 3
    piercedBall.pierceKnock = 3.2
    piercing.step(1 / 120)
    expect(piercedBall.vx).toBeGreaterThan(400)
    expect(piercedMonster.hp).toBeLessThan(999)
    expect(piercedMonster.kx).toBeGreaterThan(0)
  })
})
