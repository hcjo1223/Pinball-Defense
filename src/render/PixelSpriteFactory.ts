/**
 * Procedural sprite factory.
 *
 * Every picture in the game is built at runtime from a string "dot map" plus a
 * palette: no image files are loaded. A map is an array of equal-length rows
 * where each character is either a transparent key ('.' or ' ') or a palette
 * key. The factory rasterises a map into a 1:1 offscreen canvas (one map cell =
 * one picture dot) and caches it together with its mirrored (`flipX`) and
 * palette-swapped variants, so per-frame drawing is a single integer blit.
 */

export type DotPalette = Record<string, string>

export interface ParsedDotMap {
  w: number
  h: number
  /** Row-major colours; `null` means transparent. */
  cells: (string | null)[]
  opaque: number
}

export interface PixelSprite {
  /** Cache key: id + palette + flip variant. */
  key: string
  id: string
  w: number
  h: number
  /** 1:1 dot canvas, or null in a headless environment without a 2D context. */
  canvas: HTMLCanvasElement | null
  cells: (string | null)[]
  opaque: number
}

export type CanvasFactory = (width: number, height: number) => HTMLCanvasElement | null

const TRANSPARENT = '. '

function defaultCanvasFactory(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** Parses a dot map, validating its shape and every palette key it uses. */
export function parseDotMap(map: string[], palette: DotPalette, id = 'sprite'): ParsedDotMap {
  if (map.length === 0) throw new Error(`${id}: dot map is empty`)
  const w = map[0].length
  const cells: (string | null)[] = []
  let opaque = 0
  for (let y = 0; y < map.length; y++) {
    const row = map[y]
    if (row.length !== w) {
      throw new Error(`${id}: row ${y} is ${row.length} dots wide, expected ${w}`)
    }
    for (let x = 0; x < w; x++) {
      const ch = row[x]
      if (TRANSPARENT.includes(ch)) {
        cells.push(null)
        continue
      }
      const color = palette[ch]
      if (!color) throw new Error(`${id}: unknown palette key '${ch}' at ${x},${y}`)
      cells.push(color)
      opaque += 1
    }
  }
  return { w, h: map.length, cells, opaque }
}

/** Mirrors every row around its vertical axis. */
export function mirrorMap(map: string[]): string[] {
  return map.map((row) => row.split('').reverse().join(''))
}

/** Builds a full map from a left half, mirroring it to keep faces symmetric. */
export function mirrorHalf(halfRows: string[]): string[] {
  return halfRows.map((row) => row + row.split('').reverse().join(''))
}

function rasterise(
  pixels: (string | null)[],
  w: number,
  h: number,
  createCanvas: CanvasFactory,
  key: string,
  id: string,
  opaque: number,
): PixelSprite {
  const canvas = createCanvas(w, h)
  const ctx = canvas ? canvas.getContext('2d') : null
  if (ctx) {
    for (let y = 0; y < h; y++) {
      let x = 0
      while (x < w) {
        const color = pixels[y * w + x]
        if (!color) {
          x += 1
          continue
        }
        let run = 1
        while (x + run < w && pixels[y * w + x + run] === color) run += 1
        ctx.fillStyle = color
        ctx.fillRect(x, y, run, 1)
        x += run
      }
    }
  }
  return { key, id, w, h, canvas, cells: pixels, opaque }
}

/** One-off sprite creation (no caching). Mostly for tests and tiles. */
export function createSpriteFromMap(
  id: string,
  map: string[],
  palette: DotPalette,
  options: { createCanvas?: CanvasFactory; flipX?: boolean } = {},
): PixelSprite {
  const parsed = parseDotMap(map, palette, id)
  const pixels = options.flipX
    ? parsed.cells.map((_, index) => {
        const x = index % parsed.w
        const y = Math.floor(index / parsed.w)
        return parsed.cells[y * parsed.w + (parsed.w - 1 - x)]
      })
    : parsed.cells
  return rasterise(
    pixels,
    parsed.w,
    parsed.h,
    options.createCanvas ?? defaultCanvasFactory,
    `${id}${options.flipX ? ':flip' : ''}`,
    id,
    parsed.opaque,
  )
}

export interface SpriteQuery {
  palette?: DotPalette
  flipX?: boolean
  /** Extra cache tag (e.g. 'flash'), kept separate from the palette hash. */
  variant?: string
}

/**
 * Holds every registered dot map and hands out cached sprites.
 *
 * A palette swap is free after the first call: the swapped canvas is cached
 * under `id::<palette hash>::<variant>`, which is how monsters get a white hit
 * flash frame and the ball changes element without new art.
 */
export class PixelSpriteFactory {
  private sources = new Map<string, { map: string[]; palette: DotPalette }>()
  private cache = new Map<string, PixelSprite>()
  private readonly createCanvas: CanvasFactory

  constructor(options: { createCanvas?: CanvasFactory } = {}) {
    this.createCanvas = options.createCanvas ?? defaultCanvasFactory
  }

  define(id: string, map: string[], palette: DotPalette): void {
    parseDotMap(map, palette, id)
    this.sources.set(id, { map, palette })
    this.cache.delete(id)
  }

  has(id: string): boolean {
    return this.sources.has(id)
  }

  ids(): string[] {
    return [...this.sources.keys()]
  }

  size(): number {
    return this.cache.size
  }

  clear(): void {
    this.sources.clear()
    this.cache.clear()
  }

  get(id: string, query: SpriteQuery = {}): PixelSprite {
    const source = this.sources.get(id)
    if (!source) throw new Error(`sprite '${id}' is not defined`)
    const palette = query.palette ?? source.palette
    const paletteTag = palette === source.palette ? 'base' : paletteKeyOf(palette)
    const variant = query.variant ? `:${query.variant}` : ''
    const flip = query.flipX ? ':flip' : ''
    const key = `${id}::${paletteTag}${variant}${flip}`
    const hit = this.cache.get(key)
    if (hit) return hit

    const parsed = parseDotMap(source.map, palette, id)
    const pixels = query.flipX ? flipCells(parsed.cells, parsed.w, parsed.h) : parsed.cells
    const sprite = rasterise(
      pixels,
      parsed.w,
      parsed.h,
      this.createCanvas,
      key,
      id,
      parsed.opaque,
    )
    this.cache.set(key, sprite)
    return sprite
  }

  /** The same map drawn with every opaque dot in one colour (hit flash). */
  silhouette(id: string, color = '#ffffff', flipX = false): PixelSprite {
    const source = this.sources.get(id)
    if (!source) throw new Error(`sprite '${id}' is not defined`)
    const palette: DotPalette = {}
    for (const key of Object.keys(source.palette)) palette[key] = color
    return this.get(id, { palette, flipX, variant: `solid${hashStringOf(color)}` })
  }
}

function hashStringOf(value: string): string {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

function paletteKeyOf(palette: DotPalette): string {
  return hashStringOf(
    Object.keys(palette)
      .sort()
      .map((k) => `${k}${palette[k]}`)
      .join(''),
  )
}

function flipCells(
  cells: (string | null)[],
  w: number,
  h: number,
): (string | null)[] {
  const out: (string | null)[] = new Array(cells.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      out[y * w + x] = cells[y * w + (w - 1 - x)]
    }
  }
  return out
}
