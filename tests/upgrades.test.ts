import { describe, expect, it } from 'vitest'
import { RNG } from '../src/game/rng'
import {
  applyUpgrade,
  isAvailable,
  rollUpgrades,
  synergyList,
  UPGRADES,
  upgradeById,
  type UpgradeState,
} from '../src/game/upgrades'
import { World } from '../src/game/world'

function fresh(): { world: World; state: UpgradeState; rng: RNG } {
  return { world: new World(new RNG(42)), state: { stacks: {} }, rng: new RNG(42) }
}

describe('upgrade catalog', () => {
  it('has unique ids and readable cards', () => {
    const ids = UPGRADES.map((card) => card.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const card of UPGRADES) {
      expect(card.title.length).toBeGreaterThan(0)
      expect(card.desc.length).toBeGreaterThan(0)
      expect(card.maxStacks).toBeGreaterThan(0)
      expect(card.weight).toBeGreaterThan(0)
    }
  })

  it('covers every requested reward type', () => {
    for (const id of [
      'multi_ball',
      'fire_ball',
      'chain_ball',
      'split_ball',
      'power_ball',
      'big_ball',
      'flipper_power',
      'flipper_size',
      'gate_repair',
      'install_bumper',
      'install_coil',
      'install_furnace',
      'install_accelerator',
    ]) {
      expect(upgradeById(id)).toBeDefined()
    }
  })
})

describe('rollUpgrades', () => {
  it('offers three distinct cards', () => {
    const { world, state, rng } = fresh()
    const offers = rollUpgrades(world, state, rng, 3)
    expect(offers.length).toBe(3)
    expect(new Set(offers.map((o) => o.id)).size).toBe(3)
  })

  it('never offers a maxed-out card', () => {
    const { world, state, rng } = fresh()
    state.stacks.power_ball = upgradeById('power_ball')!.maxStacks
    const offers = rollUpgrades(world, state, rng, 99)
    expect(offers.some((o) => o.id === 'power_ball')).toBe(false)
  })

  it('drops machine install cards once every slot is used', () => {
    const { world, state, rng } = fresh()
    world.installMachine('coil')
    world.installMachine('furnace')
    world.installMachine('accelerator')
    world.installMachine('bumper')
    expect(world.freeSlotCount).toBe(0)
    const offers = rollUpgrades(world, state, rng, 99)
    expect(offers.some((o) => o.id.startsWith('install_'))).toBe(false)
  })

  it('is deterministic for a seed', () => {
    const a = fresh()
    const b = fresh()
    const first = rollUpgrades(a.world, a.state, a.rng, 3).map((c) => c.id)
    const second = rollUpgrades(b.world, b.state, b.rng, 3).map((c) => c.id)
    expect(first).toEqual(second)
  })

  it('respects availability predicates', () => {
    const { world, state } = fresh()
    const install = upgradeById('install_coil')!
    expect(isAvailable(install, world, state)).toBe(true)
    world.installMachine('coil')
    world.installMachine('coil')
    world.installMachine('bumper')
    world.installMachine('bumper')
    expect(isAvailable(install, world, state)).toBe(false)
  })
})

describe('gate repair availability', () => {
  const card = () => upgradeById('gate_repair')!

  it('stays out of the draft while the gate has lost less than 15 HP', () => {
    const { world, state } = fresh()
    expect(world.gate.hp).toBe(world.gate.maxHp)
    expect(isAvailable(card(), world, state)).toBe(false)
    world.gate.hp = world.gate.maxHp - 14
    expect(isAvailable(card(), world, state)).toBe(false)
    // 15 HP of damage is the threshold: from here the card can help.
    world.gate.hp = world.gate.maxHp - 15
    expect(isAvailable(card(), world, state)).toBe(true)
    world.gate.hp = 20
    expect(isAvailable(card(), world, state)).toBe(true)
  })

  it('never wastes a full-health draft slot on it', () => {
    const { world, state, rng } = fresh()
    const offers = rollUpgrades(world, state, rng, 99)
    expect(offers.some((offer) => offer.id === 'gate_repair')).toBe(false)

    world.gate.hp = 60
    const chipped = rollUpgrades(world, state, rng, 99)
    expect(chipped.some((offer) => offer.id === 'gate_repair')).toBe(true)
  })
})

describe('machine card weights', () => {
  const weight = (id: string) => upgradeById(id)!.weight

  it('makes install and upgrade cards heavier so the field fills up', () => {
    expect(weight('install_bumper')).toBe(10)
    expect(weight('install_coil')).toBe(9)
    expect(weight('install_furnace')).toBe(9)
    expect(weight('install_accelerator')).toBe(9)
    expect(weight('upgrade_bumper')).toBe(10)
    expect(weight('upgrade_coil')).toBe(9)
    expect(weight('upgrade_furnace')).toBe(9)
    expect(weight('upgrade_accelerator')).toBe(9)

    // Raised from 8/7 (install) and 7/6 (upgrade): every machine card is now
    // drawn more often than it used to be.
    const OLD: Record<string, number> = {
      install_bumper: 8,
      install_coil: 7,
      install_furnace: 7,
      install_accelerator: 7,
      upgrade_bumper: 7,
      upgrade_coil: 6,
      upgrade_furnace: 6,
      upgrade_accelerator: 6,
    }
    for (const [id, before] of Object.entries(OLD)) {
      expect(weight(id), `${id} weight`).toBeGreaterThan(before)
    }
  })
})

describe('applyUpgrade', () => {
  it('stacks and applies damage upgrades', () => {
    const { world, state } = fresh()
    const card = upgradeById('power_ball')!
    applyUpgrade(world, state, card)
    expect(state.stacks.power_ball).toBe(1)
    expect(world.mods.ballDamage).toBeCloseTo(1.22)
    applyUpgrade(world, state, card)
    expect(state.stacks.power_ball).toBe(2)
    expect(world.mods.ballDamage).toBeCloseTo(1.4884)
  })

  it('repairs the gate without exceeding its maximum', () => {
    const { world, state } = fresh()
    world.gate.hp = 40
    applyUpgrade(world, state, upgradeById('gate_repair')!)
    expect(world.gate.hp).toBe(70)
    world.gate.hp = 95
    applyUpgrade(world, state, upgradeById('gate_repair')!)
    expect(world.gate.hp).toBe(world.gate.maxHp)
  })

  it('adds a ball and raises the ball cap', () => {
    const { world, state } = fresh()
    world.launchBall()
    expect(world.balls.length).toBe(1)
    applyUpgrade(world, state, upgradeById('multi_ball')!)
    expect(world.mods.maxBalls).toBe(2)
    expect(world.balls.length).toBe(2)
  })

  it('lights every ball on fire and keeps new ones burning', () => {
    const { world, state } = fresh()
    const ball = world.launchBall()
    applyUpgrade(world, state, upgradeById('fire_ball')!)
    expect(world.mods.fireLevel).toBe(1)
    expect(ball.fireT).toBeGreaterThan(0)
    const newBall = world.launchBall()
    expect(world.isFlaming(newBall)).toBe(true)
  })

  it('grows the ball and the flippers', () => {
    const { world, state } = fresh()
    const ball = world.launchBall()
    const radius = ball.r
    applyUpgrade(world, state, upgradeById('big_ball')!)
    expect(ball.r).toBeCloseTo(radius + 2)
    const flipperLength = world.flippers[0].length
    applyUpgrade(world, state, upgradeById('flipper_size')!)
    expect(world.flippers[0].length).toBeGreaterThan(flipperLength)
  })

  it('installs a machine on the field', () => {
    const { world, state } = fresh()
    const before = world.machines.length
    applyUpgrade(world, state, upgradeById('install_furnace')!)
    expect(world.machines.length).toBe(before + 1)
    expect(world.machines.some((m) => m.type === 'furnace')).toBe(true)
  })

  it('summarises owned synergies for the HUD', () => {
    const { world, state } = fresh()
    expect(synergyList(state)).toEqual([])
    applyUpgrade(world, state, upgradeById('chain_ball')!)
    applyUpgrade(world, state, upgradeById('chain_ball')!)
    const list = synergyList(state)
    expect(list.length).toBe(1)
    expect(list[0].stacks).toBe(2)
    expect(list[0].title).toBe('연쇄 번개')
  })
})
