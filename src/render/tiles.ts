/**
 * Board & terrain painting.
 *
 * The static half of the playfield — 16 x 16 dot terrain tiles, the three dirt
 * lanes described by `PATH_INFO`, the castle wall and the guide rails — is
 * painted once into a quarter-size offscreen canvas and blitted every frame.
 * Nothing here moves, so it is cached; animated pieces (gate door, torches,
 * portal, machines) are drawn live by the renderer on top.
 */
import { GUIDES, PATH_INFO, PLAY } from '../game/constants'
import { DOT_H, DOT_W, fillDots, hash01, snap, strokeDots } from './pixels'

export const TILE = 16

/** Dot row where the courtyard grass ends and the castle wall begins. */
export const CASTLE_TOP = 362

/** Gate opening in dots (mirrors constants.GATE: cx 225, halfW 45, top 736). */
export const GATE_DOTS = {
  left: snap(225 - 45),
  right: snap(225 + 45),
  top: snap(736),
  bottom: snap(800),
  cx: snap(225),
}

const GRASS = ['#142c1d', '#173322', '#112718', '#1a3826']
const GRASS_LIGHT = ['#27492f', '#2d5236']
const GRASS_DARK = ['#0b1a11']
const PATH = ['#573c25', '#604530', '#4c3320']
const PATH_LIGHT = ['#75543a', '#7f5d40']
const GRAVEL = ['#6d6757', '#7d7664', '#59544a']
const STONE = ['#2b3a63', '#324470', '#26324f']
const STONE_DARK = '#151d33'
const STONE_LIGHT = '#4a5f8f'
const IRON = '#0b1220'

interface Seg {
  ax: number
  ay: number
  bx: number
  by: number
}

/** Monster lanes converted to dot space once, so terrain follows them exactly. */
const LANE_SEGMENTS: Seg[] = PATH_INFO.flatMap((path) => {
  const segs: Seg[] = []
  for (let i = 1; i < path.points.length; i++) {
    segs.push({
      ax: snap(path.points[i - 1].x),
      ay: snap(path.points[i - 1].y),
      bx: snap(path.points[i].x),
      by: snap(path.points[i].y),
    })
  }
  return segs
})

const LANE_HALF = 9.5
const LANE_HALF_NARROW = 5.2
const LANE_EDGE_PAD = 2.5

/** Lanes taper where they fan out of the portal so all three stay legible. */
function laneHalfWidth(y: number): number {
  if (y <= 54) return LANE_HALF_NARROW
  if (y >= 108) return LANE_HALF
  return LANE_HALF_NARROW + ((y - 54) / 54) * (LANE_HALF - LANE_HALF_NARROW)
}

function segment(userX: number, userY: number, seg: Seg): number {
  const dx = seg.bx - seg.ax
  const dy = seg.by - seg.ay
  const lenSq = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((userX - seg.ax) * dx + (userY - seg.ay) * dy) / lenSq))
  return Math.hypot(userX - (seg.ax + dx * t), userY - (seg.ay + dy * t))
}

/** Distance in dots from a dot position to the nearest lane centre line. */
export function laneDistance(x: number, y: number): number {
  let best = Infinity
  for (const seg of LANE_SEGMENTS) {
    const d = segment(x, y, seg)
    if (d < best) best = d
  }
  return best
}

function pick<T>(list: T[], seed: number): T {
  const frac = seed - Math.floor(seed)
  const index = Math.floor(frac * list.length) % list.length
  return list[index < 0 ? index + list.length : index]
}

/** Paints one 16 x 16 dot tile; texture is keyed on absolute dot coords. */
function paintTile(ctx: CanvasRenderingContext2D, tx: number, ty: number): void {
  const ox = tx * TILE
  const oy = ty * TILE
  if (oy + TILE > DOT_H) return
  const castle = oy + TILE > CASTLE_TOP

  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const gx = ox + x
      const gy = oy + y
      if (gx >= DOT_W) continue
      const noise = hash01(gx, gy, 7)

      if (gx < 2 || gx > DOT_W - 3 || gy < 2 || gy > DOT_H - 3) {
        ctx.fillStyle = IRON
        ctx.fillRect(gx, gy, 1, 1)
        continue
      }

      if (castle) {
        // brick course: 8 x 4 dots, offset every other row
        const row = Math.floor((gy - CASTLE_TOP) / 4)
        const shift = row % 2 === 0 ? 0 : 4
        const bx = (gx + shift) % 8
        const by = (gy - CASTLE_TOP) % 4
        if (by === 0 || bx === 0) {
          ctx.fillStyle = STONE_DARK
        } else if (noise > 0.93) {
          ctx.fillStyle = STONE_LIGHT
        } else {
          ctx.fillStyle = pick(STONE, hash01(tx, ty, 3))
        }
        ctx.fillRect(gx, gy, 1, 1)
        continue
      }

      const d = laneDistance(gx, gy)
      const half = laneHalfWidth(gy)
      const edge = half + LANE_EDGE_PAD
      if (d <= half - 1.5) {
        ctx.fillStyle = noise > 0.9 ? pick(PATH_LIGHT, noise) : pick(PATH, noise * 1.7)
      } else if (d <= half) {
        ctx.fillStyle = noise > 0.55 ? GRAVEL[0] : PATH[2]
      } else if (d <= edge) {
        ctx.fillStyle = noise > 0.35 ? pick(GRAVEL, noise) : pick(GRASS, noise)
      } else if (noise > 0.94) {
        ctx.fillStyle = pick(GRASS_LIGHT, noise * 2.3)
      } else if (noise < 0.06) {
        ctx.fillStyle = GRASS_DARK[0]
      } else {
        ctx.fillStyle = pick(GRASS, noise * 3.1)
      }
      ctx.fillRect(gx, gy, 1, 1)
    }
  }

  // per-tile decoration: grass tufts, pebbles, the odd flower
  const deco = hash01(tx, ty, 11)
  if (castle) return
  const cx = ox + 4 + Math.floor(hash01(tx, ty, 13) * 8)
  const cy = oy + 4 + Math.floor(hash01(tx, ty, 17) * 8)
  const near = laneDistance(cx, cy)
  if (deco > 0.86 && near > laneHalfWidth(cy) + LANE_EDGE_PAD + 2) {
    ctx.fillStyle = '#2f6a41'
    ctx.fillRect(cx, cy, 1, 3)
    ctx.fillRect(cx - 1, cy + 1, 1, 2)
    ctx.fillRect(cx + 1, cy + 1, 1, 2)
    ctx.fillStyle = '#8fb7ff'
    if (deco > 0.965) ctx.fillRect(cx, cy - 1, 1, 1)
  } else if (deco > 0.72 && deco <= 0.86 && near <= laneHalfWidth(cy) + LANE_EDGE_PAD) {
    ctx.fillStyle = GRAVEL[1]
    ctx.fillRect(cx, cy, 2, 1)
    ctx.fillRect(cx, cy + 1, 1, 1)
  }
}

/** Metal rail around the playing field, drawn as chunky dots. */
function paintFrame(ctx: CanvasRenderingContext2D): void {
  const left = snap(PLAY.left) - 2
  const right = snap(PLAY.right) + 2
  const top = snap(PLAY.top) - 2
  ctx.fillStyle = '#080d18'
  ctx.fillRect(0, 0, DOT_W, 2)
  ctx.fillRect(0, DOT_H - 2, DOT_W, 2)
  ctx.fillRect(0, 0, 2, DOT_H)
  ctx.fillRect(DOT_W - 2, 0, 2, DOT_H)

  ctx.fillStyle = '#2c3c5e'
  ctx.fillRect(left, top, right - left, 1)
  ctx.fillRect(left, top, 1, DOT_H - top - 1)
  ctx.fillRect(right, top, 1, DOT_H - top - 1)

  ctx.fillStyle = '#5c86c4'
  ctx.fillRect(left + 1, top + 1, right - left - 2, 1)

  // rivets
  ctx.fillStyle = '#7fa6dd'
  for (let y = top + 6; y < DOT_H - 6; y += 12) {
    ctx.fillRect(left - 1, y, 1, 1)
    ctx.fillRect(right + 1, y, 1, 1)
  }
  for (let x = left + 6; x < right - 4; x += 12) {
    ctx.fillRect(x, top - 1, 1, 1)
  }
}

/** The castle at the bottom: wall course, battlements, arch and gate posts. */
function paintCastle(ctx: CanvasRenderingContext2D): void {
  // mortar line where the grass meets the wall
  ctx.fillStyle = '#0b1322'
  ctx.fillRect(0, CASTLE_TOP - 2, DOT_W, 2)

  // merlons along the top of the wall
  ctx.fillStyle = STONE_DARK
  for (let x = 4; x < DOT_W - 4; x += 12) {
    ctx.fillRect(x, CASTLE_TOP - 6, 7, 5)
    ctx.fillStyle = STONE_LIGHT
    ctx.fillRect(x, CASTLE_TOP - 6, 7, 1)
    ctx.fillStyle = STONE_DARK
  }

  // gate arch: two posts and a stepped arch
  const { left, right, top, bottom, cx } = GATE_DOTS
  ctx.fillStyle = STONE_DARK
  ctx.fillRect(left - 4, top - 2, right - left + 8, bottom - top + 2)
  ctx.fillStyle = '#38496f'
  ctx.fillRect(left - 3, top, right - left + 6, bottom - top)
  ctx.fillStyle = STONE_LIGHT
  ctx.fillRect(left - 3, top, right - left + 6, 1)
  ctx.fillRect(left - 3, top, 1, bottom - top)

  // arch stones stepping up to the keystone
  ctx.fillStyle = STONE_DARK
  for (let i = 0; i < 5; i++) {
    const inset = 5 - i
    ctx.fillRect(left + inset, top + i, right - left - inset * 2, 1)
  }
  ctx.fillStyle = '#8fa6d8'
  fillDots(ctx, cx - 1, top + 5, 2, 2)
  ctx.fillStyle = STONE_DARK
  ctx.fillRect(left, top + 6, 2, bottom - top - 6)
  ctx.fillRect(right - 2, top + 6, 2, bottom - top - 6)

  // wall walkway shadow under the merlons
  ctx.fillStyle = 'rgba(4, 8, 18, 0.55)'
  ctx.fillRect(0, CASTLE_TOP, DOT_W, 2)
}

/** Angled guide rails that funnel the ball to the flippers. */
function paintGuides(ctx: CanvasRenderingContext2D): void {
  for (const guide of GUIDES) {
    const ax = snap(guide.ax)
    const ay = snap(guide.ay)
    const bx = snap(guide.bx)
    const by = snap(guide.by)
    ctx.fillStyle = '#0c1626'
    for (let t = 0; t <= 1; t += 0.01) {
      ctx.fillRect(Math.round(ax + (bx - ax) * t), Math.round(ay + (by - ay) * t) - 1, 1, 4)
    }
    ctx.fillStyle = '#3f7fae'
    for (let t = 0; t <= 1; t += 0.02) {
      ctx.fillRect(Math.round(ax + (bx - ax) * t), Math.round(ay + (by - ay) * t), 1, 1)
    }
    ctx.fillStyle = '#8fd8f6'
    ctx.fillRect(bx, by - 2, 2, 2)
    ctx.fillRect(ax, ay - 2, 2, 2)
  }
}

/** Paints the entire static board into a dot-sized context. */
export function paintBoard(ctx: CanvasRenderingContext2D): void {
  const cols = Math.ceil(DOT_W / TILE)
  const rows = Math.ceil(DOT_H / TILE)
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) paintTile(ctx, tx, ty)
  }
  paintGuides(ctx)
  paintCastle(ctx)
  paintFrame(ctx)
}

/** Empty machine socket: a dashed dot frame with corner pins. */
export function drawSlot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  occupied: boolean,
): void {
  const cx = Math.round(x)
  const cy = Math.round(y)
  const half = 9
  ctx.fillStyle = occupied ? 'rgba(10, 18, 32, 0.55)' : 'rgba(10, 18, 32, 0.35)'
  ctx.fillRect(cx - half, cy - half, half * 2, half * 2)
  ctx.fillStyle = occupied ? '#2b3a63' : '#33456b'
  for (let i = -half; i <= half; i += 4) {
    ctx.fillRect(cx + i, cy - half, 2, 1)
    ctx.fillRect(cx + i, cy + half, 2, 1)
    ctx.fillRect(cx - half, cy + i, 1, 2)
    ctx.fillRect(cx + half, cy + i, 1, 2)
  }
  ctx.fillStyle = '#5b7bb8'
  ctx.fillRect(cx - half, cy - half, 1, 1)
  ctx.fillRect(cx + half, cy - half, 1, 1)
  ctx.fillRect(cx - half, cy + half, 1, 1)
  ctx.fillRect(cx + half, cy + half, 1, 1)
  if (!occupied) {
    ctx.fillStyle = 'rgba(122, 170, 255, 0.35)'
    strokeDots(ctx, cx - 4, cy - 4, 9, 9)
  }
}
