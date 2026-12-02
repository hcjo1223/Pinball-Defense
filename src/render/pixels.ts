/**
 * Pixel-grid helpers.
 *
 * The board is still simulated in the 450 x 800 logical space, but it is
 * *drawn* into a 225 x 400 offscreen canvas (one picture dot = two logical
 * units) that the display canvas scales up with nearest-neighbour sampling.
 * Everything that reaches a draw call therefore goes through `snap()` so a
 * shape can never land on half a dot and blur the art.
 */

export const PIXEL_SCALE = 2
export const DOT_W = 225
export const DOT_H = 400

/** Logical coordinate -> dot grid coordinate. 2.4 -> 1, 3 -> 2, -1.4 -> -1. */
export function snap(value: number): number {
  return Math.round(value / PIXEL_SCALE)
}

/** Like `snap` but always rounds toward the top-left; handy for spans. */
export function snapDown(value: number): number {
  return Math.floor(value / PIXEL_SCALE)
}

/** Logical length -> dot length (no rounding). */
export function toDots(value: number): number {
  return value / PIXEL_SCALE
}

export interface DotBox {
  x: number
  y: number
  w: number
  h: number
}

/** Snaps a logical rectangle to integer dot edges (never thinner than one dot). */
export function dotBox(x: number, y: number, w: number, h: number): DotBox {
  const x0 = snap(x)
  const y0 = snap(y)
  const x1 = snap(x + w)
  const y1 = snap(y + h)
  return {
    x: x0,
    y: y0,
    w: Math.max(1, x1 - x0),
    h: Math.max(1, y1 - y0),
  }
}

/** Fills a rectangle given in logical units, snapped to the dot grid. */
export function fillBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const box = dotBox(x, y, w, h)
  ctx.fillRect(box.x, box.y, box.w, box.h)
}

/** Fills a rectangle already measured in dots (integer, un-snapped). */
export function fillDots(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const ix = Math.round(x)
  const iy = Math.round(y)
  const iw = Math.max(1, Math.round(w))
  const ih = Math.max(1, Math.round(h))
  ctx.fillRect(ix, iy, iw, ih)
}

/** Draws a one-dot-square outline. */
export function strokeDots(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const ix = Math.round(x)
  const iy = Math.round(y)
  const iw = Math.max(1, Math.round(w))
  const ih = Math.max(1, Math.round(h))
  ctx.fillRect(ix, iy, iw, 1)
  ctx.fillRect(ix, iy + ih - 1, iw, 1)
  ctx.fillRect(ix, iy, 1, ih)
  ctx.fillRect(ix + iw - 1, iy, 1, ih)
}

/**
 * A Bresenham line made of `size` x `size` dot squares. Coordinates are in
 * dots; they are rounded once so the line never smears across the grid.
 */
export function dotLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size = 1,
): void {
  let ax = Math.round(x0)
  let ay = Math.round(y0)
  const bx = Math.round(x1)
  const by = Math.round(y1)
  const dx = Math.abs(bx - ax)
  const dy = Math.abs(by - ay)
  const sx = ax < bx ? 1 : -1
  const sy = ay < by ? 1 : -1
  let err = dx - dy
  const half = Math.floor(size / 2)
  for (let guard = 0; guard < 4096; guard++) {
    ctx.fillRect(ax - half, ay - half, size, size)
    if (ax === bx && ay === by) break
    const e2 = err * 2
    if (e2 > -dy) {
      err -= dy
      ax += sx
    }
    if (e2 < dx) {
      err += dx
      ay += sy
    }
  }
}

/** A line drawn as single dots with a gap, for dotted rails and decals. */
export function dottedLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  on = 2,
  off = 2,
): void {
  const ax = Math.round(x0)
  const ay = Math.round(y0)
  const bx = Math.round(x1)
  const by = Math.round(y1)
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay))
  for (let i = 0; i <= steps; i++) {
    if (i % (on + off) >= on) continue
    const t = steps === 0 ? 0 : i / steps
    ctx.fillRect(Math.round(ax + (bx - ax) * t), Math.round(ay + (by - ay) * t), 1, 1)
  }
}

/** Filled pixel circle. Radius is in dots. */
export function dotDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  const r = Math.max(0.5, radius)
  const icx = Math.round(cx)
  const icy = Math.round(cy)
  const ri = Math.ceil(r)
  for (let dy = -ri; dy <= ri; dy++) {
    const span = Math.sqrt(Math.max(0, r * r - dy * dy))
    if (span < 0.25) continue
    const w = Math.max(1, Math.round(span * 2))
    ctx.fillRect(icx - Math.floor(w / 2), icy + dy, w, 1)
  }
}

/** Pixel ellipse ring (used by portal / shockwave rings). Radius in dots. */
export function dotRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  steps = 28,
): void {
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    ctx.fillRect(
      Math.round(cx + Math.cos(a) * rx),
      Math.round(cy + Math.sin(a) * ry),
      1,
      1,
    )
  }
}

/** Deterministic 0..1 noise, so board decoration is stable between frames. */
export function hash01(x: number, y: number, seed = 0): number {
  let h = x * 374761393 + y * 668265263 + seed * 2246822519
  h = (h ^ (h >>> 13)) * 1274126177
  h = h ^ (h >>> 16)
  return ((h >>> 0) % 100000) / 100000
}

/** Stable string hash, used to key palette-swapped sprite caches. */
export function hashString(value: string): string {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

export function paletteKey(palette: Record<string, string>): string {
  return hashString(
    Object.keys(palette)
      .sort()
      .map((k) => `${k}${palette[k]}`)
      .join(''),
  )
}
