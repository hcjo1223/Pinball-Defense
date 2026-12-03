/**
 * The art of Ballwark, drawn as string dot maps.
 *
 * Nothing here is loaded from disk: every monster, machine, ball and flame is a
 * literal grid of characters plus a palette, handed to `PixelSpriteFactory`.
 * Symmetric creatures are authored as an 8-dot half and mirrored, which keeps
 * faces centred without hand-copying the other side.
 */
import type { MachineType } from '../game/machines'
import type { MonsterType } from '../game/monster'
import {
  PixelSpriteFactory,
  mirrorHalf,
  type DotPalette,
  type PixelSprite,
} from './PixelSpriteFactory'
import { SpriteSheet } from './SpriteSheet'

// --------------------------------------------------------------- palettes ---

export const GOBLIN_PALETTE: DotPalette = {
  o: '#0b1a10',
  g: '#7ce87f',
  d: '#2f6b3c',
  e: '#f6ffe9',
  r: '#ff3355',
  t: '#f4f0d8',
  h: '#d8e8a0',
}

export const SCOUT_PALETTE: DotPalette = {
  o: '#3a2a08',
  y: '#ffd766',
  d: '#b9861a',
  e: '#fff6c9',
  r: '#ff5e5e',
  h: '#fff0a8',
}

export const ORC_PALETTE: DotPalette = {
  o: '#2a1208',
  g: '#ffa06a',
  d: '#a8451f',
  e: '#ffe9b0',
  r: '#ff2d3f',
  t: '#f7f0dc',
  m: '#8d9bb5',
  h: '#f7f0dc',
}

export const BOSS_PALETTE: DotPalette = {
  o: '#170d24',
  g: '#b184f0',
  d: '#6a43a8',
  e: '#ffe9ff',
  r: '#ff3f8f',
  t: '#f7f0dc',
  c: '#ffd166',
  m: '#55628a',
  l: '#93a4c9',
  h: '#f7f0dc',
}

export const GOBLIN_WARRIOR_PALETTE: DotPalette = {
  o: '#0a1408',
  g: '#7ce87f',
  d: '#2f6b3c',
  e: '#f6ffe9',
  r: '#ff3355',
  m: '#9aa5b3',
  n: '#4d5661',
  k: '#d5dee8',
  s: '#6b4423',
  b: '#c08442',
}

export const GOBLIN_WIZARD_PALETTE: DotPalette = {
  o: '#150c1e',
  p: '#9a76ff',
  d: '#42297f',
  c: '#5ee7ff',
  e: '#f2f6ff',
  w: '#3b3f4a',
}

export const UNDEAD_KNIGHT_PALETTE: DotPalette = {
  o: '#0b0d14',
  m: '#7a8492',
  n: '#454e5b',
  k: '#b6c2d1',
  e: '#9dffe8',
  g: '#6b7c5e',
  b: '#cfdae8',
  w: '#ffffff',
  r: '#c0392b',
}

export const BALL_PALETTES: Record<BallSkin, DotPalette> = {
  // 1 outline, 2 body, 3 highlight, 4 shade
  steel: { 1: '#22405c', 2: '#cfdcea', 3: '#ffffff', 4: '#89a4c0' },
  fire: { 1: '#7a2208', 2: '#ff9a3c', 3: '#fff3c0', 4: '#d13c12' },
  chain: { 1: '#1d4d8a', 2: '#7fd8ff', 3: '#ffffff', 4: '#ffd43b' },
  split: { 1: '#13603a', 2: '#6ee77f', 3: '#eafff0', 4: '#2f9e56' },
}

export type BallSkin = 'steel' | 'fire' | 'chain' | 'split'

const BUMPER_PALETTE: DotPalette = {
  o: '#0b1d2e',
  m: '#3f7fae',
  l: '#8fd8f6',
  c: '#dffbff',
  w: '#ffffff',
}

const COIL_PALETTE: DotPalette = {
  o: '#141033',
  b: '#4a3fa0',
  p: '#8f7bff',
  l: '#e8e2ff',
  w: '#ffffff',
}

const FURNACE_PALETTE: DotPalette = {
  o: '#1c1014',
  s: '#5d4652',
  l: '#9c8296',
  k: '#140b10',
  r: '#ff6a3d',
}

const ACCEL_PALETTE: DotPalette = {
  o: '#0a2333',
  s: '#2f5f7e',
  l: '#6fd0f0',
  a: '#eaffff',
  k: '#061320',
}

/** Ballista turret: a dark rim over two wood tones, with bright steel on top. */
const BALLISTA_PALETTE: DotPalette = {
  o: '#1a1109',
  m: '#6b3f1c',
  c: '#a06432',
  w: '#d6dee9',
  k: '#eaffff',
}

const FLAME_PALETTE: DotPalette = {
  y: '#fff3a8',
  o: '#ffb347',
  r: '#ff6a2a',
  k: '#a02208',
}

const PORTAL_PALETTE: DotPalette = {
  k: '#2a1250',
  m: '#7a3fd0',
  p: '#c04ff0',
  w: '#ffd6ff',
}

// ------------------------------------------------------------------ maps ---

const GOBLIN_A = mirrorHalf([
  '........',
  '...oo...',
  '..ohho..',
  '.ogggggg',
  'oggggggg',
  'oggggggg',
  'oggeeggg',
  'oggerggg',
  'oggggggg',
  'oggtgggg',
  '.ogggggg',
  '..dddddd',
  '..oggggg',
  '..oggggg',
  '..oooo..',
  '..ooo...',
])

const GOBLIN_B = mirrorHalf([
  '........',
  '...oo...',
  '..ohho..',
  '.ogggggg',
  'oggggggg',
  'oggggggg',
  'oggeeggg',
  'oggerggg',
  'oggggggg',
  'oggtgggg',
  '.ogggggg',
  '..dddddd',
  '..oggggg',
  '..oggggg',
  '.ooooo..',
  '.ooo....',
])

const SCOUT_A = mirrorHalf([
  '........',
  '.......o',
  '......oo',
  '.....oyy',
  '....oyyy',
  '...oyyye',
  '..oyyyye',
  '.oyyyyyy',
  'oyyyyyyy',
  '.oyyyyyy',
  '..oyyyyy',
  '...oyyyy',
  '....oyyy',
  '.....oyy',
  '......oo',
  '........',
])

const SCOUT_B = mirrorHalf([
  '........',
  '.......o',
  '......oo',
  '.....oyy',
  '....oyyy',
  '...oyyyy',
  '..oyyyye',
  '.oyyyyyy',
  'oyyyyyyy',
  '.oyyyyyy',
  '..oyyyyy',
  '...oyyyy',
  '....oyyy',
  '.....oyy',
  '......oo',
  '........',
])

const ORC_A = mirrorHalf([
  '........',
  '....oo..',
  '...ohho.',
  '..oggggg',
  '.ogggggg',
  'oggggggg',
  'ogeegggg',
  'ogergggg',
  'oggtgggg',
  '.ogggggg',
  '..dddddd',
  'ommggggg',
  'ommggggg',
  '.ogggggg',
  '..ooo...',
  '........',
])

const ORC_B = mirrorHalf([
  '........',
  '....oo..',
  '...ohho.',
  '..oggggg',
  '.ogggggg',
  'oggggggg',
  'ogeegggg',
  'ogergggg',
  'oggtgggg',
  '.ogggggg',
  '..dddddd',
  'ommggggg',
  'omgggggg',
  '.ogggggg',
  '.ooo....',
  '........',
])

const BOSS_HALF = [
  '................',
  '......c...c.....',
  '......cc.cc.....',
  '...ccccccccccccc',
  '...ccccccccccccc',
  '...ooooooooooooo',
  '.ohhgggggggggggg',
  '.ogggggggggggggg',
  'oggggggggggggggg',
  'oggggggggggggggg',
  'oggggggggggggggg',
  'oggggeeggggggggg',
  'oggggerggggggggg',
  'oggggeeggggggggg',
  'oggggggggggggggg',
  'ogggtggggggggggg',
  'oggggggggggggggg',
  '.ogggggggggggggg',
  '..oooooooooooooo',
  '..ommmmmmmmmmmmm',
  '.ommmmmmmmmmmmmm',
  'ommmmmmmmmmmmmmm',
  'omllmmmmmmmmmllm',
  'ommmgggggggggmmm',
  'ommmgggggggggmmm',
  'ommmgggrrggggmmo',
  'ommmggggggggmmmo',
  '.ommggggggggmmo.',
  '..oooggggggooo..',
  '....oggggggo....',
  '....oooooooo....',
  '................',
]

/**
 * Stamps a small overlay map onto a body map: every non-transparent cell of
 * the overlay replaces the cell underneath, so equipment (an axe, a staff, a
 * greatsword) can sit off-centre on an otherwise mirrored body.
 */
export function stampMap(base: string[], overlay: string[], ox: number, oy: number): string[] {
  const out = base.map((row) => row.split(''))
  for (let y = 0; y < overlay.length; y++) {
    const line = overlay[y]
    const ty = oy + y
    if (ty < 0 || ty >= out.length) continue
    for (let x = 0; x < line.length; x++) {
      const ch = line[x]
      if (ch === '.' || ch === ' ') continue
      const tx = ox + x
      if (tx < 0 || tx >= out[ty].length) continue
      out[ty][tx] = ch
    }
  }
  return out.map((row) => row.join(''))
}

/** Goblin warrior body, 16 x 18: steel helm, red eyes, thick outline. */
const WARRIOR_A_BODY = mirrorHalf([
  '...ooooo',
  '..okkkkk',
  '..omkkkk',
  '..ommmmm',
  '..onnnnn',
  '..odgggg',
  '..ogeegg',
  '..ogergg',
  '..oggggg',
  '..ogeeeg',
  '.ooggggg',
  '.omggggg',
  'ommmgggg',
  'ommmgggg',
  '.ommgggg',
  '..oggggo',
  '..oggggo',
  '..onnnno',
])

const WARRIOR_B_BODY = mirrorHalf([
  '...ooooo',
  '..okkkkk',
  '..omkkkk',
  '..ommmmm',
  '..onnnnn',
  '..odgggg',
  '..ogeegg',
  '..ogergg',
  '..oggggg',
  '..ogeeeg',
  '.ooggggg',
  '.omggggg',
  'ommmgggg',
  'ommmgggg',
  '.ommgggg',
  '..oggggg',
  '...ogggo',
  '...onngo',
])

/** Round steel shield with a rim and a boss, stamped on the left arm. */
const WARRIOR_SHIELD = [
  '.ooo.',
  'okmko',
  'okmko',
  'okmko',
  'okmko',
  '.omo.',
  '..o..',
]

/** War axe raised over the right shoulder: a wide bright head on a haft. */
const WARRIOR_AXE = [
  '.oooo.',
  'okkkko',
  'okmmko',
  'ommmmo',
  '.oooo.',
  '..bo..',
  '..bo..',
  '..bo..',
  '..bo..',
  '..bo..',
  '..bo..',
  '..oo..',
]

const GOBLIN_WARRIOR_A = stampMap(
  stampMap(WARRIOR_A_BODY, WARRIOR_SHIELD, 0, 11),
  WARRIOR_AXE,
  11,
  5,
)

const GOBLIN_WARRIOR_B = stampMap(
  stampMap(WARRIOR_B_BODY, WARRIOR_SHIELD, 0, 10),
  WARRIOR_AXE,
  11,
  6,
)

/** Hooded purple robe, cyan visor: 16 x 18, mirrored for the hood. */
const WIZARD_A_BODY = mirrorHalf([
  '.....ooo',
  '....oppp',
  '...opppp',
  '...opppp',
  '...opdpp',
  '...opddd',
  '...opdcc',
  '...opdce',
  '...opddd',
  '...opppp',
  '..oppppp',
  '..opdppp',
  '..oppccc',
  '..oppppp',
  '.opppppp',
  '.oppdppp',
  '.opppppp',
  '.odddddd',
])

const WIZARD_B_BODY = mirrorHalf([
  '.....ooo',
  '....oppp',
  '...opppp',
  '...opppp',
  '...opdpp',
  '...opddd',
  '...opdcc',
  '...opdce',
  '...opddd',
  '...opppp',
  '..oppppp',
  '..opdppp',
  '..oppccc',
  '..oppppp',
  '.opppppp',
  '.oppdppp',
  '.opppppp',
  '.odddddd',
])

/** Staff: a cyan orb over a wooden haft, stamped just outside the robe. */
const WIZARD_STAFF = [
  '.oo.',
  'occo',
  'occo',
  '.oo.',
  '..w.',
  '..w.',
  '..w.',
  '..w.',
  '..w.',
  '..w.',
  '..o.',
]

const GOBLIN_WIZARD_A = stampMap(WIZARD_A_BODY, WIZARD_STAFF, 12, 4)
const GOBLIN_WIZARD_B = stampMap(WIZARD_B_BODY, WIZARD_STAFF, 12, 5)

/** Great helm, glowing visor and pauldrons of the undead knight: 20 x 22. */
const KNIGHT_A_HALF = [
  '......oooo',
  '....oommmm',
  '...omkkmmm',
  '...ommmmmm',
  '...onnnnnn',
  '...oneeeen',
  '...onnnnnn',
  '...ogggggg',
  '..oommmmmm',
  '.ommmmmmmm',
  'ommmmmmmmm',
  'ommkkmmmmm',
  'ommmmmmmmr',
  'onnnmmmmmr',
  'onnnmmmmmr',
  '.onnmmmmmr',
  '.onnnmmmmm',
  '..oommmmmm',
  '....onnnn.',
  '....onnnn.',
  '....onnnn.',
  '....oonnn.',
]

const KNIGHT_B_HALF = [
  '......oooo',
  '....oommmm',
  '...omkkmmm',
  '...ommmmmm',
  '...onnnnnn',
  '...oneeeen',
  '...onnnnnn',
  '...ogggggg',
  '..oommmmmm',
  '.ommmmmmmm',
  'ommmmmmmmm',
  'ommkkmmmmm',
  'ommmmmmmmr',
  'onnnmmmmmr',
  'onnnmmmmmr',
  '.onnmmmmmr',
  '.onnnmmmmm',
  '..oommmmmm',
  '...oonnnn.',
  '...oonnnn.',
  '....onnnn.',
  '....oonnn.',
]

/** Greatsword, blade up, held in the right gauntlet. */
const KNIGHT_SWORD = [
  '.oo.',
  'obbo',
  'obbo',
  'obbo',
  'obbo',
  'obbo',
  'obbo',
  'oooo',
  '.oo.',
  '.oo.',
]

/**
 * The halves are padded by two dots before mirroring, so the 20 x 22 body sits
 * on a 24-dot canvas with room for the greatsword beside the right pauldron.
 */
const KNIGHT_A_BODY = mirrorHalf(KNIGHT_A_HALF.map((row) => '..' + row))
const KNIGHT_B_BODY = mirrorHalf(KNIGHT_B_HALF.map((row) => '..' + row))

const UNDEAD_KNIGHT_A = stampMap(KNIGHT_A_BODY, KNIGHT_SWORD, 20, 3)
const UNDEAD_KNIGHT_B = stampMap(KNIGHT_B_BODY, KNIGHT_SWORD, 20, 4)

const BOSS_A = mirrorHalf(BOSS_HALF)

const BOSS_B = mirrorHalf(
  BOSS_HALF.map((row, index) => {
    if (index === 29) return '....ogggggol....'
    if (index === 30) return '...oooooooooo...'
    return row
  }),
)

/** 8 x 8 ball, one map reused by every element palette. */
export const BALL_MAP = [
  '..1111..',
  '.122221.',
  '12333221',
  '12333221',
  '12222231',
  '12224441',
  '.124441.',
  '..1111..',
]

const FLAME_FRAMES: string[][] = [
  ['..y..', '.yy..', '.oyo.', 'oyyoo', '.ooo.', '.....'],
  ['...y.', '..yy.', '.oyy.', 'oyyyo', '.ooo.', '.....'],
  ['.y...', '.yy..', '.yyy.', 'oyyoo', '.ooo.', '.....'],
  ['..y..', '.yyy.', 'oyyy.', 'oyyyo', '.ooo.', '.....'],
]

const ARROW_MAP = ['..a..', '.aaa.', 'aa.aa', '..a..', '..a..']

const FURNACE_MAP = mirrorHalf([
  '.ooooooooo',
  'ollllllllo',
  'osssssssso',
  'okkkkkkkko',
  'okkkkkkkko',
  'okkkkkkkko',
  'okkkkkkkko',
  'okkkkkkkko',
  'osssssssso',
  'ollllllllo',
  '.ooooooooo',
])

const ACCEL_MAP = mirrorHalf([
  '.ooooooooo',
  'ollllllllo',
  'osssssssso',
  '.okkkkkko.',
  '.okkkkkko.',
  '.okkkkkko.',
  '.okkkkkko.',
  '.okkkkkko.',
  'osssssssso',
  'ollllllllo',
  '.ooooooooo',
])

const BOLT_MAP = [
  '...ll',
  '..ll.',
  '.lll.',
  'llll.',
  '..ll.',
  '.ll..',
  'll...',
]

/**
 * Ballista housing: a round wooden turret. The bow limbs and the bolt are
 * painted over it in `render.ts`, so the tower keeps the round silhouette the
 * bumper and the coil use and still shows what it is.
 */
const BALLISTA_MAP = discMap(9, 'c', 'm', 'o')

/** Rasterises a filled disc of dots with three concentric colour bands. */
export function discMap(radius: number, core: string, mid: string, rim: string): string[] {
  const size = Math.ceil(radius) * 2 + 1
  const c = (size - 1) / 2
  const rows: string[] = []
  for (let y = 0; y < size; y++) {
    let row = ''
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c)
      if (d > radius + 0.2) row += '.'
      else if (d > radius - 1.4) row += rim
      else if (d > radius * 0.42) row += mid
      else row += core
    }
    rows.push(row)
  }
  return rows
}

/** Four bright swirl frames for the spawn portal. */
export function portalMap(frame: number, w = 24, h = 16): string[] {
  const rows: string[] = []
  const cx = (w - 1) / 2
  const cy = (h - 1) / 2
  for (let y = 0; y < h; y++) {
    let row = ''
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / (w / 2)
      const dy = (y - cy) / (h / 2)
      const r = Math.hypot(dx, dy)
      if (r > 1) {
        row += '.'
        continue
      }
      const angle = Math.atan2(dy, dx)
      const swirl = Math.sin(angle * 2 + r * 5 - (frame * Math.PI) / 2)
      if (r < 0.22) row += 'w'
      else if (r > 0.88) row += 'k'
      else if (swirl > 0.55) row += 'w'
      else if (swirl > 0.05) row += 'p'
      else row += 'm'
    }
    rows.push(row)
  }
  return rows
}

// ------------------------------------------------------------- art bundle ---

export interface MonsterArt {
  frames: PixelSprite[]
  flash: PixelSprite[]
  sheet: SpriteSheet
  /** Pixels per second the walk cycle runs at for a monster of this speed. */
  walkFps: (speed: number) => number
}

export interface SpriteLibrary {
  factory: PixelSpriteFactory
  monsters: Record<MonsterType, MonsterArt>
  balls: Record<BallSkin, PixelSprite>
  bumper: PixelSprite[]
  coil: PixelSprite
  bolt: PixelSprite
  furnace: PixelSprite
  accelerator: PixelSprite
  ballista: PixelSprite
  flame: SpriteSheet
  arrow: PixelSprite
  portal: SpriteSheet
  torch: SpriteSheet
}

const MONSTER_MAPS: Record<MonsterType, { maps: string[][]; palette: DotPalette; fps: number }> =
  {
    goblin: { maps: [GOBLIN_A, GOBLIN_B], palette: GOBLIN_PALETTE, fps: 4.5 },
    scout: { maps: [SCOUT_A, SCOUT_B], palette: SCOUT_PALETTE, fps: 8 },
    orc: { maps: [ORC_A, ORC_B], palette: ORC_PALETTE, fps: 3.2 },
    boss: { maps: [BOSS_A, BOSS_B], palette: BOSS_PALETTE, fps: 2.6 },
    goblin_warrior: { maps: [GOBLIN_WARRIOR_A, GOBLIN_WARRIOR_B], palette: GOBLIN_WARRIOR_PALETTE, fps: 3.8 },
    goblin_wizard: { maps: [GOBLIN_WIZARD_A, GOBLIN_WIZARD_B], palette: GOBLIN_WIZARD_PALETTE, fps: 3.4 },
    undead_knight: { maps: [UNDEAD_KNIGHT_A, UNDEAD_KNIGHT_B], palette: UNDEAD_KNIGHT_PALETTE, fps: 2.8 },
  }

/**
 * Registers every sprite and returns the handles the renderer draws with.
 * Passing a factory keeps the caller in charge of the canvas backend (tests use
 * a stub so the art can be validated without a DOM).
 */
export function buildSpriteLibrary(
  factory: PixelSpriteFactory = new PixelSpriteFactory(),
): SpriteLibrary {
  const monsters = {} as Record<MonsterType, MonsterArt>
  for (const type of Object.keys(MONSTER_MAPS) as MonsterType[]) {
    const spec = MONSTER_MAPS[type]
    spec.maps.forEach((map, index) => factory.define(`${type}_${index}`, map, spec.palette))
    const frames = spec.maps.map((_, index) => factory.get(`${type}_${index}`))
    const flash = spec.maps.map((_, index) => factory.silhouette(`${type}_${index}`))
    monsters[type] = {
      frames,
      flash,
      sheet: new SpriteSheet(frames, spec.fps),
      walkFps: (speed: number) => Math.min(11, spec.fps + speed * 0.05),
    }
  }

  factory.define('ball', BALL_MAP, BALL_PALETTES.steel)
  const balls = {} as Record<BallSkin, PixelSprite>
  for (const skin of Object.keys(BALL_PALETTES) as BallSkin[]) {
    balls[skin] = factory.get('ball', { palette: BALL_PALETTES[skin] })
  }

  factory.define('bumper_idle', discMap(11, 'c', 'm', 'o'), BUMPER_PALETTE)
  factory.define('bumper_hit1', discMap(11, 'w', 'l', 'o'), BUMPER_PALETTE)
  factory.define('bumper_hit2', discMap(11, 'w', 'w', 'o'), BUMPER_PALETTE)
  factory.define('coil', discMap(9, 'p', 'b', 'o'), COIL_PALETTE)
  factory.define('bolt', BOLT_MAP, COIL_PALETTE)
  factory.define('furnace', FURNACE_MAP, FURNACE_PALETTE)
  factory.define('accelerator', ACCEL_MAP, ACCEL_PALETTE)
  factory.define('ballista', BALLISTA_MAP, BALLISTA_PALETTE)
  FLAME_FRAMES.forEach((map, index) => factory.define(`flame_${index}`, map, FLAME_PALETTE))
  factory.define('arrow', ARROW_MAP, ACCEL_PALETTE)
  portalMap(0).forEach((_, frame) => {
    factory.define(`portal_${frame}`, portalMap(frame), PORTAL_PALETTE)
  })
  FLAME_FRAMES.forEach((_, frame) => {
    // torches reuse the flame shapes with a deeper palette
    factory.define(`torch_${frame}`, FLAME_FRAMES[frame], {
      y: '#ffe9a8',
      o: '#ffab3d',
      r: '#f2681f',
      k: '#8c2a06',
    })
  })

  return {
    factory,
    monsters,
    balls,
    bumper: [
      factory.get('bumper_idle'),
      factory.get('bumper_hit1'),
      factory.get('bumper_hit2'),
    ],
    coil: factory.get('coil'),
    bolt: factory.get('bolt'),
    furnace: factory.get('furnace'),
    accelerator: factory.get('accelerator'),
    ballista: factory.get('ballista'),
    flame: new SpriteSheet(
      [0, 1, 2, 3].map((index) => factory.get(`flame_${index}`)),
      9,
    ),
    arrow: factory.get('arrow'),
    portal: new SpriteSheet(
      [0, 1, 2, 3].map((index) => factory.get(`portal_${index}`)),
      5,
    ),
    torch: new SpriteSheet(
      [0, 1, 2, 3].map((index) => factory.get(`torch_${index}`)),
      7,
    ),
  }
}

/** Element palette for a ball, chosen from the run's upgrades. */
export function ballSkin(options: {
  flaming: boolean
  chain: boolean
  split: boolean
}): BallSkin {
  if (options.flaming) return 'fire'
  if (options.chain) return 'chain'
  if (options.split) return 'split'
  return 'steel'
}

export function machineSpriteSize(type: MachineType, art: SpriteLibrary): PixelSprite {
  switch (type) {
    case 'bumper':
      return art.bumper[0]
    case 'coil':
      return art.coil
    case 'furnace':
      return art.furnace
    case 'accelerator':
      return art.accelerator
    case 'ballista':
      return art.ballista
  }
}
