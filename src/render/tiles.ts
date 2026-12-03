/**
 * Board & terrain painting.
 *
 * The static half of the playfield — 16 x 16 dot terrain tiles, the three dirt
 * lanes described by `PATH_INFO`, the wooden plunger lane, the castle walls and
 * the gate — is painted once into a quarter-size offscreen canvas and blitted
 * every frame. Nothing here moves, so it is cached; animated pieces (gate door,
 * torches, portal, machines, the plunger spring) are drawn live by the renderer.
 *
 * Every stone wall is painted from the same `WALLS` list the physics collides
 * against, so the top of the masonry and the surface the ball bounces off are
 * the same line.
 */
import {
  ARCH,
  FIELD_CX,
  GATE,
  LANE,
  LANE_GATE,
  PATH_INFO,
  PLAY,
  RAMP_LEFT,
  RAMP_RIGHT,
  WALLS,
  WALL_R,
} from '../game/constants'
import { DOT_H, DOT_W, dotLine, fillDots, hash01, snap, strokeDots } from './pixels'

export const TILE = 16

/** Gate opening in dots, straight from the physics gate (never a copy of it). */
export const GATE_DOTS = {
  left: snap(GATE.cx - GATE.halfW),
  right: snap(GATE.cx + GATE.halfW),
  top: snap(GATE.top),
  bottom: snap(GATE.bottom),
  cx: snap(GATE.cx),
}

/**
 * Bright arcade palette: saturated lawn green underfoot, terracotta dirt
 * lanes with a dark brown pixel border, and neutral slate masonry so the
 * castle reads as clean hardware against the colour. The old board was a
 * night-time wood-and-blue-stone table; this one is a sunny tabletop.
 */
const GRASS = ['#3eb84d', '#3aad48', '#45c257', '#33a341']
const GRASS_LIGHT = ['#63d96f', '#58cd68']
const GRASS_DARK = ['#1f7a30']
const GRASS_TUFT = '#2b8a3a'
const FLOWERS = ['#f7fff2', '#ffe36e', '#ffd6e8']
const PATH = ['#e88844', '#e07f3c', '#d67432']
const PATH_LIGHT = ['#f5a45c', '#f0a058']
const PATH_DARK = '#c4652a'
/** The dark brown pixel rim that separates a dirt lane from the lawn. */
const PATH_BORDER = ['#7a4520', '#6b3a1c']
const GRAVEL = ['#8a4f22', '#7a4520', '#5c3315']
const STONE = ['#5f6875', '#6b7480', '#525a66']
const STONE_DARK = '#2b3138'
const STONE_LIGHT = '#8b94a1'
const STONE_FACE = '#5a626e'
const STONE_SEAM = '#3a414c'
const IRON = '#1c2027'
const SLATE_FLOOR = '#4a525f'
const SLATE_SEAM = '#2b3138'
const SLATE_LIGHT = '#6f7885'
const SLATE_RIVET = '#9aa4b2'

interface Seg {
  ax: number
  ay: number
  bx: number
  by: number
}

interface DPoint {
  x: number
  y: number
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

/** Point inside the playfield: used to decide which side of a wall is "up". */
const FIELD_ANCHOR: DPoint = { x: snap(FIELD_CX), y: snap(470) }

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

const toDots = (points: { x: number; y: number }[]): DPoint[] =>
  points.map((p) => ({ x: snap(p.x), y: snap(p.y) }))

// ------------------------------------------------------------------ masonry

/** Castle brickwork filling a dot rectangle (clipped by the caller). */
function brickRows(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  seed: number,
): void {
  const BW = 8
  const BH = 4
  const firstRow = Math.floor(y0 / BH) - 1
  const lastRow = Math.ceil(y1 / BH) + 1
  for (let row = firstRow; row <= lastRow; row++) {
    const ry = row * BH
    const shift = row % 2 === 0 ? 0 : -4
    const firstCell = Math.floor(x0 / BW) - 1
    const lastCell = Math.ceil(x1 / BW) + 1
    for (let cell = firstCell; cell <= lastCell; cell++) {
      const rx = cell * BW + shift
      const tone = hash01(cell, row, seed)
      ctx.fillStyle = tone > 0.94 ? STONE_LIGHT : pick(STONE, tone * 3.7)
      ctx.fillRect(rx, ry, BW, BH)
      ctx.fillStyle = STONE_DARK
      ctx.fillRect(rx, ry, BW, 1)
      ctx.fillRect(rx, ry, 1, BH)
      if (tone > 0.82) {
        ctx.fillStyle = STONE_SEAM
        ctx.fillRect(rx + 2, ry + 2, 4, 1)
      }
    }
  }
}

/** A filled stone footprint (the bulk of the castle below the ramps). */
function stoneMass(
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number }[],
  seed: number,
): void {
  const pts = toDots(points)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  ctx.closePath()
  ctx.clip()
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  brickRows(ctx, Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2, seed)
  ctx.restore()
}

/**
 * A chunky stone wall along a polyline. The band is centred on the line and is
 * exactly `r` thick on each side, matching the physics capsule of the same
 * radius. The side facing `FIELD_ANCHOR` gets a bright coping edge.
 */
function stoneBand(
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number }[],
  r: number,
  seed: number,
  coping = true,
): void {
  const pts = toDots(points)
  if (pts.length < 2) return
  const width = Math.max(2, Math.round((r / 2) * 2))
  const half = Math.max(1, Math.floor(width / 2))

  ctx.fillStyle = IRON
  for (let i = 1; i < pts.length; i++) {
    dotLine(ctx, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, width + 2)
  }
  ctx.fillStyle = STONE_FACE
  for (let i = 1; i < pts.length; i++) {
    dotLine(ctx, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, width)
  }

  let cell = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    if (len < 0.001) continue
    const ux = dx / len
    const uy = dy / len
    let nx = -uy
    let ny = ux
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    if ((FIELD_ANCHOR.x - mx) * nx + (FIELD_ANCHOR.y - my) * ny < 0) {
      nx = -nx
      ny = -ny
    }

    // long blocks with mortar seams every three dots
    for (let s = 0; s < len; s += 3) {
      cell += 1
      ctx.fillStyle = hash01(cell, seed, 9) > 0.55 ? '#69737f' : '#565f6b'
      for (let k = 0; k < 3 && s + k < len; k++) {
        const px = a.x + ux * (s + k)
        const py = a.y + uy * (s + k)
        for (let t = -half + 1; t < half; t++) {
          ctx.fillRect(Math.round(px + nx * t), Math.round(py + ny * t), 1, 1)
        }
      }
      ctx.fillStyle = STONE_DARK
      const seam = Math.min(len, s + 3)
      const sx = a.x + ux * seam
      const sy = a.y + uy * seam
      for (let t = -half; t <= half; t++) {
        ctx.fillRect(Math.round(sx + nx * t), Math.round(sy + ny * t), 1, 1)
      }
    }

    if (!coping) continue
    for (let s = 0; s <= len; s += 1) {
      const px = a.x + ux * s
      const py = a.y + uy * s
      ctx.fillStyle = '#b9c2cf'
      ctx.fillRect(Math.round(px + nx * (half - 0.4)), Math.round(py + ny * (half - 0.4)), 1, 1)
      ctx.fillStyle = '#8b94a1'
      ctx.fillRect(Math.round(px + nx * (half - 1.4)), Math.round(py + ny * (half - 1.4)), 1, 1)
      ctx.fillStyle = '#191d23'
      ctx.fillRect(Math.round(px - nx * (half + 0.4)), Math.round(py - ny * (half + 0.4)), 1, 1)
    }
  }
}

// -------------------------------------------------------------------- tiles

/** Paints one 16 x 16 dot tile; texture is keyed on absolute dot coords. */
function paintTile(ctx: CanvasRenderingContext2D, tx: number, ty: number): void {
  const ox = tx * TILE
  const oy = ty * TILE
  if (oy + TILE > DOT_H) return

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

      const d = laneDistance(gx, gy)
      const half = laneHalfWidth(gy)
      const edge = half + LANE_EDGE_PAD
      if (d <= half - 1.5) {
        // packed terracotta dirt: bright grains, darker clumps, a few pale specs
        ctx.fillStyle =
          noise > 0.9 ? pick(PATH_LIGHT, noise) : noise < 0.06 ? PATH_DARK : pick(PATH, noise * 1.7)
      } else if (d <= half + 0.6) {
        // the dark brown pixel rim that outlines every lane
        ctx.fillStyle = pick(PATH_BORDER, noise)
      } else if (d <= edge) {
        // the lawn grows right up to the rim
        ctx.fillStyle = noise > 0.62 ? pick(GRASS_LIGHT, noise) : pick(GRASS, noise * 1.7)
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

  // per-tile decoration: sunny lawn tufts, the odd flower, pebbles on the dirt
  const deco = hash01(tx, ty, 11)
  const cx = ox + 3 + Math.floor(hash01(tx, ty, 13) * 10)
  const cy = oy + 4 + Math.floor(hash01(tx, ty, 17) * 9)
  const near = laneDistance(cx, cy)
  const rim = laneHalfWidth(cy) + LANE_EDGE_PAD
  if (deco > 0.8 && near > rim + 2) {
    // grass tuft: three blades with a bright tip
    ctx.fillStyle = GRASS_TUFT
    ctx.fillRect(cx, cy, 1, 3)
    ctx.fillRect(cx - 1, cy + 1, 1, 2)
    ctx.fillRect(cx + 1, cy + 1, 1, 2)
    ctx.fillStyle = '#8fe89a'
    ctx.fillRect(cx, cy - 1, 1, 1)
    ctx.fillRect(cx - 2, cy + 2, 1, 1)
  } else if (deco > 0.68 && near > rim + 2) {
    // a tiny field flower: coloured petals around a gold centre
    ctx.fillStyle = pick(FLOWERS, deco * 5)
    ctx.fillRect(cx, cy - 1, 1, 1)
    ctx.fillRect(cx - 1, cy, 1, 1)
    ctx.fillRect(cx + 1, cy, 1, 1)
    ctx.fillRect(cx, cy + 1, 1, 1)
    ctx.fillStyle = '#ffd166'
    ctx.fillRect(cx, cy, 1, 1)
  } else if (deco > 0.55 && deco <= 0.68 && near <= rim) {
    // pebble on the dirt shoulder
    ctx.fillStyle = hash01(cx, cy, 23) > 0.5 ? GRAVEL[0] : GRAVEL[2]
    ctx.fillRect(cx, cy, 2, 1)
    ctx.fillRect(cx, cy + 1, 1, 1)
  }
}

// ------------------------------------------------------------- big pieces

/** Slate floor of the plunger lane (the shooter channel on the right). */
function paintLaneFloor(ctx: CanvasRenderingContext2D): void {
  const x0 = snap(LANE.innerX + WALL_R)
  const x1 = snap(PLAY.right)
  const y0 = snap(56)
  const y1 = snap(LANE.floorY)

  ctx.save()
  ctx.beginPath()
  ctx.rect(x0, y0, x1 - x0, y1 - y0)
  ctx.clip()
  // brushed slate panels with a raised left edge
  for (let x = x0 - 1; x < x1 + 1; x += 4) {
    const tone = hash01(x, 3, 13)
    ctx.fillStyle = tone > 0.62 ? SLATE_FLOOR : '#444c58'
    ctx.fillRect(x, y0, 4, y1 - y0)
    ctx.fillStyle = SLATE_SEAM
    ctx.fillRect(x, y0, 1, y1 - y0)
    ctx.fillStyle = SLATE_LIGHT
    ctx.fillRect(x + 1, y0, 1, y1 - y0)
  }
  // horizontal seams and rivets, so the lane reads as a steel channel
  ctx.fillStyle = 'rgba(20, 24, 30, 0.55)'
  for (let y = y0 + 5; y < y1; y += 11) ctx.fillRect(x0, y, x1 - x0, 1)
  ctx.fillStyle = 'rgba(220, 230, 245, 0.12)'
  for (let y = y0 + 9; y < y1; y += 11) ctx.fillRect(x0, y, x1 - x0, 1)
  ctx.fillStyle = SLATE_RIVET
  for (let y = y0 + 3; y < y1 - 2; y += 11) {
    ctx.fillRect(x0 + 2, y, 1, 1)
    ctx.fillRect(x1 - 3, y, 1, 1)
  }
  ctx.restore()
}

/** The masonry bulk: below both ramps, and the corner above the lane arch. */
function paintStoneMasses(ctx: CanvasRenderingContext2D): void {
  // lower-left: everything under the left ramp
  stoneMass(
    ctx,
    [
      { x: RAMP_LEFT.ax, y: RAMP_LEFT.ay },
      { x: RAMP_LEFT.bx, y: RAMP_LEFT.by },
      { x: RAMP_LEFT.bx, y: 800 },
      { x: 0, y: 800 },
      { x: 0, y: RAMP_LEFT.ay },
    ],
    21,
  )
  // lower-right: under the right ramp, under the lane floor and the lane column
  stoneMass(
    ctx,
    [
      { x: RAMP_RIGHT.ax, y: LANE.floorY },
      { x: PLAY.right, y: LANE.floorY },
      { x: PLAY.right, y: 800 },
      { x: RAMP_RIGHT.bx, y: 800 },
      { x: RAMP_RIGHT.bx, y: RAMP_RIGHT.by },
      { x: RAMP_RIGHT.ax, y: RAMP_RIGHT.ay },
    ],
    22,
  )
  // top-right corner above the lane arch
  stoneMass(ctx, [...ARCH, { x: PLAY.right, y: PLAY.top }].reverse(), 23)
}

/** Paints the ramps, the lane walls and the arch from the physics list. */
function paintWalls(ctx: CanvasRenderingContext2D): void {
  // outer table walls: the ball is clamped to PLAY, so the stone sits outside
  stoneBand(
    ctx,
    [
      { x: PLAY.left - WALL_R, y: 18 },
      { x: PLAY.left - WALL_R, y: RAMP_LEFT.ay },
    ],
    WALL_R,
    31,
  )
  stoneBand(ctx, [{ x: 14, y: PLAY.top - WALL_R }, { x: ARCH[0].x, y: PLAY.top - WALL_R }], WALL_R, 32)
  stoneBand(
    ctx,
    [{ x: PLAY.right + WALL_R, y: PLAY.top }, { x: PLAY.right + WALL_R, y: 800 }],
    WALL_R,
    33,
  )

  let seed = 41
  for (const wall of WALLS) {
    stoneBand(ctx, [{ x: wall.ax, y: wall.ay }, { x: wall.bx, y: wall.by }], wall.r, seed++)
  }

  // the one-way flap across the lane mouth: hinge at the bottom, plank leaning
  // up-left, so the exit reads as a gate rather than a bare hole
  const gx = snap(LANE_GATE.ax)
  const gy0 = snap(LANE_GATE.by)
  const gy1 = snap(LANE_GATE.ay)
  ctx.fillStyle = IRON
  fillDots(ctx, gx - 1, gy0 - 1, 5, gy1 - gy0 + 2)
  ctx.fillStyle = '#2b3138'
  dotLine(ctx, gx, gy1 - 2, gx + 1, gy0 + 1, 2)
  ctx.fillStyle = '#8b94a1'
  dotLine(ctx, gx + 1, gy1 - 3, gx + 2, gy0 + 2, 1)
  ctx.fillStyle = '#c3cbd6'
  for (let y = gy1 - 4; y > gy0 + 2; y -= 4) fillDots(ctx, gx + 1, y, 1, 2)
  // hinge block
  ctx.fillStyle = '#1c2027'
  fillDots(ctx, gx - 1, gy1 - 1, 5, 3)
  ctx.fillStyle = '#c3cbd6'
  fillDots(ctx, gx + 1, gy1 - 1, 1, 1)
  // chevrons on the lane floor just under the mouth: the lane only fires outward
  ctx.fillStyle = '#e0a63c'
  const arrowY = snap(86)
  for (const offset of [0, 5]) {
    const cx = snap(LANE.innerX + WALL_R) + 4 + offset
    ctx.fillRect(cx, arrowY - 3, 1, 7)
    ctx.fillRect(cx - 1, arrowY - 2, 1, 5)
    ctx.fillRect(cx - 2, arrowY - 1, 1, 3)
    ctx.fillRect(cx - 3, arrowY, 1, 1)
  }
}

/** Stone jambs of the gate and the dark cavity the ball drains into. */
function paintGate(ctx: CanvasRenderingContext2D): void {
  const { left, right, top, bottom } = GATE_DOTS

  ctx.fillStyle = '#080c15'
  ctx.fillRect(left, top, right - left, bottom - top)

  for (const [x0, x1] of [
    [left - 6, left],
    [right, right + 6],
  ]) {
    ctx.fillStyle = STONE_DARK
    ctx.fillRect(x0, top - 3, x1 - x0, bottom - top + 3)
    ctx.fillStyle = STONE_FACE
    ctx.fillRect(x0 + 1, top - 2, x1 - x0 - 2, bottom - top + 2)
    ctx.fillStyle = '#aab4c2'
    ctx.fillRect(x0 + 1, top - 2, x1 - x0 - 2, 1)
    ctx.fillStyle = STONE_DARK
    for (let y = top + 2; y < bottom; y += 4) ctx.fillRect(x0 + 1, y, x1 - x0 - 2, 1)
  }

  // keystone over the arch of the gate
  ctx.fillStyle = STONE_DARK
  fillDots(ctx, GATE_DOTS.cx - 3, top - 4, 7, 4)
  ctx.fillStyle = '#b9c2cf'
  fillDots(ctx, GATE_DOTS.cx - 2, top - 3, 5, 1)
}

/** Outer iron frame of the table. */
function paintFrame(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#14171d'
  ctx.fillRect(0, 0, DOT_W, 2)
  ctx.fillRect(0, DOT_H - 2, DOT_W, 2)
  ctx.fillRect(0, 0, 2, DOT_H)
  ctx.fillRect(DOT_W - 2, 0, 2, DOT_H)

  ctx.fillStyle = '#2b3138'
  ctx.fillRect(2, 2, DOT_W - 4, 1)
  ctx.fillRect(2, DOT_H - 3, DOT_W - 4, 1)
  ctx.fillRect(2, 2, 1, DOT_H - 4)
  ctx.fillRect(DOT_W - 3, 2, 1, DOT_H - 4)

  ctx.fillStyle = '#9aa4b2'
  for (let y = 8; y < DOT_H - 6; y += 12) {
    ctx.fillRect(1, y, 1, 1)
    ctx.fillRect(DOT_W - 2, y, 1, 1)
  }
  for (let x = 8; x < DOT_W - 6; x += 12) ctx.fillRect(x, 1, 1, 1)
}

/** Paints the entire static board into a dot-sized context. */
export function paintBoard(ctx: CanvasRenderingContext2D): void {
  const cols = Math.ceil(DOT_W / TILE)
  const rows = Math.ceil(DOT_H / TILE)
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) paintTile(ctx, tx, ty)
  }
  paintLaneFloor(ctx)
  paintStoneMasses(ctx)
  paintWalls(ctx)
  paintGate(ctx)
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
  ctx.fillStyle = occupied ? 'rgba(30, 36, 44, 0.55)' : 'rgba(30, 36, 44, 0.35)'
  ctx.fillRect(cx - half, cy - half, half * 2, half * 2)
  ctx.fillStyle = occupied ? '#3a414c' : '#454d59'
  for (let i = -half; i <= half; i += 4) {
    ctx.fillRect(cx + i, cy - half, 2, 1)
    ctx.fillRect(cx + i, cy + half, 2, 1)
    ctx.fillRect(cx - half, cy + i, 1, 2)
    ctx.fillRect(cx + half, cy + i, 1, 2)
  }
  ctx.fillStyle = '#8b94a1'
  ctx.fillRect(cx - half, cy - half, 1, 1)
  ctx.fillRect(cx + half, cy - half, 1, 1)
  ctx.fillRect(cx - half, cy + half, 1, 1)
  ctx.fillRect(cx + half, cy + half, 1, 1)
  if (!occupied) {
    ctx.fillStyle = 'rgba(190, 215, 240, 0.35)'
    strokeDots(ctx, cx - 4, cy - 4, 9, 9)
  }
}
