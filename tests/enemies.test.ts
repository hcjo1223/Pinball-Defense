import { describe, expect, it } from 'vitest'
import { PATH_INFO } from '../src/game/constants'
import {
  createMonster,
  knockbackResist,
  MONSTER_LABEL,
  monsterStats,
  WIZARD_AURA_RADIUS,
  WIZARD_BUFF_SPEED,
  WIZARD_BUFF_TIME,
  WIZARD_CAST_INTERVAL,
  WIZARD_FIRST_CAST,
} from '../src/game/monster'
import { RNG } from '../src/game/rng'
import { buildWave, ELITE_FROM_WAVE, rollMonsterType } from '../src/game/waves'
import { World } from '../src/game/world'
import { PixelSpriteFactory } from '../src/render/PixelSpriteFactory'
import {
  buildSpriteLibrary,
  GOBLIN_WARRIOR_PALETTE,
  GOBLIN_WIZARD_PALETTE,
  UNDEAD_KNIGHT_PALETTE,
} from '../src/render/sprites'

const STEP = 1 / 120

function run(world: World, seconds: number): void {
  const steps = Math.round(seconds / STEP)
  for (let i = 0; i < steps; i++) world.step(STEP)
}

function makeWorld(seed = 3): World {
  const world = new World(new RNG(seed))
  const ball = world.launchBall()
  world.releasePlunger()
  world.drainEvents()
  // Park the ball out of harm's way in the top-left corner for aura tests.
  ball.x = 40
  ball.y = 60
  ball.vx = 0
  ball.vy = 0
  return world
}

function makeFactory(): PixelSpriteFactory {
  return new PixelSpriteFactory({
    createCanvas: (w, h) =>
      ({
        width: w,
        height: h,
        getContext: () => ({ fillStyle: '#000', fillRect: () => {} }),
      }) as unknown as HTMLCanvasElement,
  })
}

describe('new elites', () => {
  it('names and stat-lines the three new enemies', () => {
    expect(MONSTER_LABEL.goblin_warrior).toBe('고블린 전사')
    expect(MONSTER_LABEL.goblin_wizard).toBe('고블린 위자드')
    expect(MONSTER_LABEL.undead_knight).toBe('언데드 기사')

    const goblin = monsterStats('goblin', 1)
    const warrior = monsterStats('goblin_warrior', 1)
    const knight = monsterStats('undead_knight', 1)
    const wizard = monsterStats('goblin_wizard', 1)

    // the warrior is a heavier goblin; the knight is heavier than an orc
    expect(warrior.hp).toBeGreaterThan(goblin.hp * 1.5)
    expect(warrior.speed).toBeLessThan(goblin.speed)
    expect(knight.hp).toBeGreaterThan(monsterStats('orc', 1).hp)
    expect(knight.speed).toBeLessThan(warrior.speed)
    expect(knight.damage).toBeGreaterThan(monsterStats('orc', 1).damage)
    // the wizard walks slower than the line it buffs
    expect(wizard.speed).toBeLessThan(goblin.speed)
    expect(wizard.score).toBeGreaterThan(goblin.score)
  })

  it('keeps the elites inside the wave scaling', () => {
    for (const type of ['goblin_warrior', 'goblin_wizard', 'undead_knight'] as const) {
      const first = monsterStats(type, 1)
      const late = monsterStats(type, 8)
      expect(late.hp).toBeGreaterThan(first.hp)
      expect(late.score).toBeGreaterThan(first.score)
    }
  })

  it('resists knockback with the undead knight only', () => {
    expect(knockbackResist('undead_knight')).toBe(0.5)
    expect(knockbackResist('goblin')).toBe(1)
    expect(knockbackResist('goblin_warrior')).toBe(1)
    expect(knockbackResist('boss')).toBe(1)
  })
})

describe('elite waves', () => {
  it('unlocks the warrior, wizard and knight on their own waves', () => {
    expect(ELITE_FROM_WAVE).toEqual({
      goblin_warrior: 2,
      goblin_wizard: 3,
      undead_knight: 4,
    })
    // roll 0.02 is inside every elite band once it is unlocked
    expect(rollMonsterType(1, 0.02)).toBe('goblin')
    expect(rollMonsterType(2, 0.02)).toBe('goblin_warrior')
    expect(rollMonsterType(2, 0.08)).toBe('goblin_warrior')
    expect(rollMonsterType(3, 0.02)).toBe('goblin_wizard')
    expect(rollMonsterType(4, 0.02)).toBe('undead_knight')
    // the plain goblin still fills the tail of every roll table
    expect(rollMonsterType(9, 0.99)).toBe('goblin')
  })

  it('builds wave 1 from goblins only and later waves with all three elites', () => {
    expect(buildWave(1, new RNG(11)).every((entry) => entry.type === 'goblin')).toBe(true)

    const late = new Set<string>()
    for (let seed = 1; seed <= 12; seed++) {
      for (const entry of buildWave(6, new RNG(seed))) late.add(entry.type)
    }
    expect(late.has('goblin_warrior')).toBe(true)
    expect(late.has('goblin_wizard')).toBe(true)
    expect(late.has('undead_knight')).toBe(true)
    // the original archetypes did not disappear
    expect(late.has('scout')).toBe(true)
    expect(late.has('orc')).toBe(true)
    expect(late.has('goblin')).toBe(true)
  })

  it('never brings an elite in before its wave, whatever the seed', () => {
    for (const seed of [1, 7, 42, 99, 2026]) {
      const early = buildWave(1, new RNG(seed))
      expect(early.every((entry) => entry.type === 'goblin')).toBe(true)
      const wave3 = buildWave(3, new RNG(seed)).map((entry) => entry.type)
      expect(wave3).not.toContain('undead_knight')
    }
  })
})

describe('undead knight armour', () => {
  it('takes half the shove and half the distance of a goblin hit', () => {
    const world = new World(new RNG(5))
    const knight = createMonster('undead_knight', 0, 1, 300)
    const goblin = createMonster('goblin', 1, 1, 300)
    world.monsters.push(knight, goblin)

    world.hitMonster(knight, 1, 1, 0, 600)
    world.hitMonster(goblin, 1, 1, 0, 600)

    expect(knight.kx).toBeGreaterThan(0)
    expect(knight.kx).toBeCloseTo(goblin.kx * 0.5, 6)
    // the goblin is knocked further back than the knight
    expect(knight.s).toBeGreaterThan(goblin.s)
  })

  it('does not lose its damage or its place in the march to the resist', () => {
    const world = new World(new RNG(5))
    const knight = createMonster('undead_knight', 0, 1, 300)
    world.monsters.push(knight)
    const hp = knight.hp
    world.hitMonster(knight, 10, 0, -1, 0)
    expect(knight.hp).toBe(hp - 10)
    expect(knight.alive).toBe(true)
  })
})

describe('goblin wizard aura', () => {
  it('first casts after its intro and then on its own clock', () => {
    const wizard = createMonster('goblin_wizard', 0, 1, 200)
    expect(wizard.castT).toBe(WIZARD_FIRST_CAST)
    expect(wizard.castAnim).toBe(0)
    expect(WIZARD_CAST_INTERVAL).toBeGreaterThan(WIZARD_BUFF_TIME * 0.5)
    expect(WIZARD_AURA_RADIUS).toBeGreaterThan(80)
  })

  it('buffing nearby allies while leaving distant ones alone', () => {
    const world = makeWorld()
    const wizard = createMonster('goblin_wizard', 0, 1, 300)
    const near = createMonster('goblin', 0, 1, 330)
    // Same lane, far down the walkway: out of aura reach without leaving the
    // path sampling that drives every monster position.
    const far = createMonster('goblin', 0, 1, 560)
    world.monsters.push(wizard, near, far)

    const wizardS = wizard.s
    const farS = far.s
    run(world, WIZARD_FIRST_CAST + 0.05)

    expect(near.buffT).toBeGreaterThan(0)
    expect(far.buffT).toBe(0)
    // the buffed goblin out-runs the unbuffed one over the same window
    const nearGain = near.s - 330
    const farGain = far.s - farS
    expect(nearGain / Math.max(0.001, farGain)).toBeGreaterThan(1.1)
    expect(wizard.s).toBeGreaterThan(wizardS)
    expect(WIZARD_BUFF_SPEED).toBeGreaterThan(1)
  })

  it('lights the aura ring and reports the cast', () => {
    const world = makeWorld()
    const wizard = createMonster('goblin_wizard', 0, 1, 300)
    // Arrow volleys fly from wave 1 now, so the wizard is made unkillable for
    // this fixture: the test is about the cast ring, not about surviving.
    wizard.hp = 999
    wizard.maxHp = 999
    world.monsters.push(wizard)
    world.drainEvents()
    world.shockwaves.length = 0

    run(world, WIZARD_FIRST_CAST + 0.02)

    expect(wizard.castAnim).toBeGreaterThan(0)
    expect(world.shockwaves.length).toBeGreaterThan(0)
    expect(world.drainEvents().some((event) => event.type === 'cast')).toBe(true)
  })

  it('a buffed monster walks measurably faster than its base speed', () => {
    const world = makeWorld()
    const goblin = createMonster('goblin', 0, 1, 250)
    world.monsters.push(goblin)
    const base = goblin.speed
    goblin.buffT = 1
    const before = goblin.s
    run(world, 0.25)
    const travelled = goblin.s - before
    expect(travelled).toBeGreaterThan(base * 0.25 * 1.1)
    expect(travelled).toBeLessThanOrEqual(base * WIZARD_BUFF_SPEED * 0.25 + 1)
  })

  it('keeps the last lane position sane when a buffed monster walks to the gate', () => {
    const world = new World(new RNG(7))
    const knight = createMonster('undead_knight', 0, 1, PATH_INFO[0].total - 2)
    world.monsters.push(knight)
    knight.buffT = 2
    run(world, 0.5)
    expect(world.monsters.length).toBe(0)
  })
})

describe('elite sprites', () => {
  it('registers two frames per elite, mirrored to the same silhouette', () => {
    const art = buildSpriteLibrary(makeFactory())
    for (const type of ['goblin_warrior', 'goblin_wizard', 'undead_knight'] as const) {
      const monster = art.monsters[type]
      expect(monster.frames.length).toBe(2)
      expect(monster.flash.length).toBe(2)
      expect(monster.frames[0].opaque).toBeGreaterThan(100)
      // a thick dark outline: every sprite carries its own outline colour
      expect(monster.frames[0].cells).toContain(paletteOutlineFor(type))
      expect(monster.frames[1].opaque).toBeGreaterThan(monster.frames[0].opaque * 0.9)
    }
  })

  it('gives each elite its own palette', () => {
    const outlines = [
      GOBLIN_WARRIOR_PALETTE.o,
      GOBLIN_WIZARD_PALETTE.o,
      UNDEAD_KNIGHT_PALETTE.o,
    ]
    expect(new Set(outlines).size).toBe(outlines.length)
    expect(GOBLIN_WIZARD_PALETTE.p).toBe('#9a76ff')
    expect(UNDEAD_KNIGHT_PALETTE.e).toBe('#9dffe8')
  })
})

function paletteOutlineFor(type: 'goblin_warrior' | 'goblin_wizard' | 'undead_knight'): string {
  if (type === 'goblin_warrior') return GOBLIN_WARRIOR_PALETTE.o
  if (type === 'goblin_wizard') return GOBLIN_WIZARD_PALETTE.o
  return UNDEAD_KNIGHT_PALETTE.o
}
