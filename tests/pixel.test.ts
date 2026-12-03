import { describe, expect, it } from 'vitest'
import { Game } from '../src/game/game'
import {
  PixelSpriteFactory,
  createSpriteFromMap,
  mirrorHalf,
  mirrorMap,
  parseDotMap,
} from '../src/render/PixelSpriteFactory'
import { SpriteSheet, blitSprite } from '../src/render/SpriteSheet'
import { DOT_W, DOT_H, dotBox, dotLine, dotDisc, fillDots, snap } from '../src/render/pixels'
import { BALL_MAP, BALL_PALETTES, buildSpriteLibrary, discMap, portalMap } from '../src/render/sprites'
import { laneDistance } from '../src/render/tiles'
import { PATH_INFO } from '../src/game/constants'

interface Recorder {
  rects: number[][]
  images: number[][]
}

/** A stub canvas backend so the sprite pipeline can be tested without a DOM. */
function makeFactory(): { factory: PixelSpriteFactory; recorder: Recorder } {
  const recorder: Recorder = { rects: [], images: [] }
  const factory = new PixelSpriteFactory({
    createCanvas: (w, h) =>
      ({
        width: w,
        height: h,
        getContext: () => ({
          fillStyle: '#000',
          fillRect: (x: number, y: number, rw: number, rh: number) => {
            recorder.rects.push([x, y, rw, rh])
          },
        }),
      }) as unknown as HTMLCanvasElement,
  })
  return { factory, recorder }
}

function makeContext(): { ctx: CanvasRenderingContext2D; recorder: Recorder } {
  const recorder: Recorder = { rects: [], images: [] }
  const ctx = {
    fillStyle: '#000',
    globalAlpha: 1,
    fillRect: (x: number, y: number, w: number, h: number) => {
      recorder.rects.push([x, y, w, h])
    },
    drawImage: (...args: unknown[]) => {
      recorder.images.push(args as number[])
    },
  } as unknown as CanvasRenderingContext2D
  return { ctx, recorder }
}

const PALETTE = { '1': '#111111', '2': '#222222' }
const MAP = ['1122', '1..2', '....', '2211']

describe('dot grid snapping', () => {
  it('halves logical units and rounds to whole dots', () => {
    expect(snap(0)).toBe(0)
    expect(snap(1)).toBe(1)
    expect(snap(2.4)).toBe(1)
    expect(snap(3)).toBe(2)
    expect(snap(2.9)).toBe(1)
    expect(snap(-1.4)).toBe(-1)
    expect(snap(-2.6)).toBe(-1)
    expect(snap(450)).toBe(DOT_W)
    expect(snap(800)).toBe(DOT_H)
  })

  it('snaps rectangle edges independently and never collapses to zero', () => {
    expect(dotBox(20, 34, 4, 4)).toEqual({ x: 10, y: 17, w: 2, h: 2 })
    const tiny = dotBox(10, 10, 0.4, 0.4)
    expect(tiny.w).toBeGreaterThanOrEqual(1)
    expect(tiny.h).toBeGreaterThanOrEqual(1)
  })

  it('draws lines and discs with integer dot arguments only', () => {
    const { ctx, recorder } = makeContext()
    dotLine(ctx, 1.4, 2.6, 12.7, 9.2, 2)
    dotDisc(ctx, 10.5, 3.4, 3.6)
    fillDots(ctx, 4.4, 5.6, 2.2, 2.9)
    expect(recorder.rects.length).toBeGreaterThan(5)
    for (const args of recorder.rects) {
      for (const value of args) expect(Number.isInteger(value)).toBe(true)
    }
  })
})

describe('dot maps', () => {
  it('parses transparency, colours and the opaque count', () => {
    const parsed = parseDotMap(MAP, PALETTE)
    expect(parsed.w).toBe(4)
    expect(parsed.h).toBe(4)
    expect(parsed.cells[0]).toBe('#111111')
    expect(parsed.cells[4 + 1]).toBeNull()
    expect(parsed.opaque).toBe(4 + 2 + 0 + 4)
  })

  it('rejects ragged rows and unknown palette keys', () => {
    expect(() => parseDotMap(['12', '123'], PALETTE)).toThrow(/expected 2/)
    expect(() => parseDotMap(['1x'], PALETTE)).toThrow(/unknown palette key/)
  })

  it('mirrors rows and mirrored halves are symmetric', () => {
    expect(mirrorMap(['12.', '..3'])).toEqual(['.21', '3..'])
    const boss = mirrorHalf(['..12', '.123'])
    expect(boss[0]).toBe('..1221..')
    expect(boss[1]).toBe('.123321.')
    expect(boss[0]).toBe([...boss[0]].reverse().join(''))
  })
})

describe('PixelSpriteFactory', () => {
  it('rasterises rows as 1-dot runs', () => {
    const { factory, recorder } = makeFactory()
    factory.define('test', MAP, PALETTE)
    const sprite = factory.get('test')
    expect(sprite.w).toBe(4)
    expect(sprite.h).toBe(4)
    expect(sprite.opaque).toBe(10)
    // first row is "1122" -> two runs of two dots
    expect(recorder.rects[0]).toEqual([0, 0, 2, 1])
    expect(recorder.rects[1]).toEqual([2, 0, 2, 1])
  })

  it('caches identical queries and keeps palette swaps apart', () => {
    const { factory } = makeFactory()
    factory.define('test', MAP, PALETTE)
    const base = factory.get('test')
    expect(factory.get('test')).toBe(base)
    const swapped = factory.get('test', { palette: { '1': '#ff0000', '2': '#00ff00' } })
    expect(swapped).not.toBe(base)
    expect(swapped.cells[0]).toBe('#ff0000')
    expect(factory.get('test')).toBe(base)
  })

  it('mirrors pixels for flipX and caches the variant separately', () => {
    const { factory } = makeFactory()
    factory.define('test', MAP, PALETTE)
    const flipped = factory.get('test', { flipX: true })
    expect(flipped.cells[0]).toBe('#222222')
    expect(flipped.cells[1]).toBe('#222222')
    expect(flipped.cells[2]).toBe('#111111')
    expect(flipped.opaque).toBe(factory.get('test').opaque)
    expect(factory.get('test', { flipX: true })).toBe(flipped)
  })

  it('builds a single-colour silhouette for hit flashes', () => {
    const { factory } = makeFactory()
    factory.define('test', MAP, PALETTE)
    const flash = factory.silhouette('test', '#ffffff')
    expect(flash.cells[0]).toBe('#ffffff')
    expect(flash.cells[5]).toBeNull()
    expect(flash.opaque).toBe(10)
  })

  it('throws for unknown ids and keeps size() bounded by distinct variants', () => {
    const { factory } = makeFactory()
    expect(() => factory.get('missing')).toThrow(/not defined/)
    factory.define('test', MAP, PALETTE)
    factory.get('test')
    factory.get('test')
    factory.get('test', { flipX: true })
    expect(factory.size()).toBe(2)
  })

  it('creates a one-off sprite without caching', () => {
    const sprite = createSpriteFromMap('one', MAP, PALETTE, { createCanvas: () => null })
    expect(sprite.w).toBe(4)
    expect(sprite.canvas).toBeNull()
  })
})

describe('SpriteSheet', () => {
  const { factory } = makeFactory()
  factory.define('a', ['11', '11'], PALETTE)
  factory.define('b', ['22', '22'], PALETTE)

  it('maps time to frames with fps and wraps when looping', () => {
    const sheet = new SpriteSheet([factory.get('a'), factory.get('b')], 10)
    expect(sheet.frameIndexAt(0)).toBe(0)
    expect(sheet.frameIndexAt(0.05)).toBe(0)
    expect(sheet.frameIndexAt(0.11)).toBe(1)
    expect(sheet.frameIndexAt(0.21)).toBe(0)
    expect(sheet.at(0.15)).toBe(sheet.frames[1].sprite)
  })

  it('honours per-frame hold weights', () => {
    const sheet = new SpriteSheet(
      [
        { sprite: factory.get('a'), hold: 3 },
        { sprite: factory.get('b'), hold: 1 },
      ],
      10,
    )
    expect(sheet.frameIndexAt(0.2)).toBe(0)
    expect(sheet.frameIndexAt(0.31)).toBe(1)
  })

  it('clamps when it does not loop', () => {
    const sheet = new SpriteSheet([factory.get('a'), factory.get('b')], 10, false)
    expect(sheet.frameIndexAt(10)).toBe(1)
  })

  it('blits centred on whole dots', () => {
    const { ctx, recorder } = makeContext()
    const sprite = factory.get('a')
    blitSprite(ctx, sprite, 10.4, 20.6)
    expect(recorder.images.length).toBe(1)
    expect(recorder.images[0][1]).toBe(9)
    expect(recorder.images[0][2]).toBe(20)
  })
})

describe('procedural art', () => {
  it('builds every sprite without a ragged map or missing palette key', () => {
    const { factory } = makeFactory()
    const art = buildSpriteLibrary(factory)
    expect(Object.keys(art.monsters).sort()).toEqual([
      'boss',
      'goblin',
      'goblin_warrior',
      'goblin_wizard',
      'orc',
      'scout',
      'undead_knight',
    ])
    expect(art.monsters.boss.frames[0].w).toBe(32)
    expect(art.monsters.goblin.frames[0].w).toBe(16)
    expect(art.monsters.goblin_warrior.frames[0].w).toBe(16)
    expect(art.monsters.goblin_wizard.frames[0].w).toBe(16)
    expect(art.monsters.undead_knight.frames[0].w).toBe(24)
    expect(art.balls.steel.w).toBe(8)
    expect(art.portal.length).toBe(4)
    expect(art.flame.length).toBe(4)
    expect(art.factory.size()).toBeGreaterThan(30)
  })

  it('gives each element its own ball palette', () => {
    const { factory } = makeFactory()
    const art = buildSpriteLibrary(factory)
    const steel = art.balls.steel.cells[2]
    const fire = art.balls.fire.cells[2]
    const chain = art.balls.chain.cells[2]
    const split = art.balls.split.cells[2]
    expect(new Set([steel, fire, chain, split]).size).toBe(4)
  })

  it('generates square discs and four distinct portal frames', () => {
    const disc = discMap(4, 'c', 'm', 'o')
    expect(disc.length).toBe(9)
    expect(disc[0].length).toBe(9)
    expect(disc[4][4]).toBe('c')
    const frames = [0, 1, 2, 3].map((f) => portalMap(f).join('\n'))
    expect(new Set(frames).size).toBe(4)
  })

  it('keeps the authored ball map 8 x 8 for every palette', () => {
    for (const palette of Object.values(BALL_PALETTES)) {
      const parsed = parseDotMap(BALL_MAP, palette)
      expect(parsed.w).toBe(8)
      expect(parsed.h).toBe(8)
    }
  })
})

describe('terrain lanes', () => {
  it('is on the lane at the path points and off it beside them', () => {
    // The lanes are painted from the same PATH_INFO the monsters walk, so a
    // sample at a walkway point (converted to the dot grid) sits on the dirt.
    const centre = PATH_INFO[0].points[0]
    const mid = PATH_INFO[0].points[3]
    expect(laneDistance(snap(centre.x), snap(centre.y))).toBeLessThan(0.6)
    expect(laneDistance(snap(mid.x), snap(mid.y))).toBeLessThan(1.5)
    expect(laneDistance(20, 200)).toBeGreaterThan(30)
  })
})

describe('hitstop', () => {
  it('freezes the simulation for the configured window then resumes', () => {
    const game = new Game(99)
    game.start()
    const ball = game.world.balls[0]
    game.hitstop = 0.07
    const y0 = ball.y
    game.update(0.03)
    expect(ball.y).toBe(y0)
    expect(game.hitstop).toBeGreaterThan(0)
    game.update(0.03)
    game.update(0.03)
    expect(game.hitstop).toBe(0)
    game.update(0.03)
    expect(ball.y).not.toBe(y0)
  })
})
