import type { Vec } from './geometry'

/** Logical board resolution. The canvas is always drawn in these units. */
export const W = 450
export const H = 800

/** Playfield walls (the ball bounces inside). */
export const PLAY = { left: 20, right: 430, top: 34 }

export const GRAVITY = 1750
export const MAX_BALL_SPEED = 1550
export const BALL_BASE_R = 8.5
export const BALL_BASE_DAMAGE = 11

/** Castle gate sits at the bottom centre; monsters walk down into it. */
export const GATE = { cx: 225, top: 736, bottom: 800, halfW: 45 }
export const GATE_MAX_HP = 100
export const DRAIN_PENALTY = 2
export const RESPAWN_DELAY = 1.15

/** Monster spawn point at the top of the board. */
export const SPAWN: Vec = { x: 225, y: 104 }

/** Where a (re)launched ball leaves the gate-side launcher. */
export const LAUNCH = { x: 225, y: 664, speed: 1370 }

export const FLIPPER_LEFT = {
  pivot: { x: 140, y: 700 },
  length: 74,
  thickness: 13,
  restAngle: 0.56,
  activeAngle: -0.62,
}

export const FLIPPER_RIGHT = {
  pivot: { x: 310, y: 700 },
  length: 74,
  thickness: 13,
  restAngle: Math.PI - 0.56,
  activeAngle: Math.PI + 0.62,
}
/** Angled lower guide rails that funnel the ball onto the flipper pivots. */
export const GUIDES: { ax: number; ay: number; bx: number; by: number }[] = [
  { ax: PLAY.left, ay: 592, bx: 106, by: 664 },
  { ax: PLAY.right, ay: 592, bx: 344, by: 664 },
]
export const GUIDE_R = 6

/** Monster walkways: centre lane plus mirrored side lanes. */
export const PATHS: Vec[][] = [
  [
    { x: 225, y: 104 },
    { x: 225, y: 186 },
    { x: 206, y: 262 },
    { x: 208, y: 404 },
    { x: 216, y: 520 },
    { x: 225, y: 640 },
    { x: 225, y: 744 },
  ],
  [
    { x: 225, y: 104 },
    { x: 186, y: 156 },
    { x: 148, y: 232 },
    { x: 140, y: 344 },
    { x: 144, y: 452 },
    { x: 168, y: 556 },
    { x: 204, y: 672 },
    { x: 225, y: 744 },
  ],
  [
    { x: 225, y: 104 },
    { x: 264, y: 156 },
    { x: 302, y: 232 },
    { x: 310, y: 344 },
    { x: 306, y: 452 },
    { x: 282, y: 556 },
    { x: 246, y: 672 },
    { x: 225, y: 744 },
  ],
]

export const LANE_NAMES = ['중앙', '좌측', '우측'] as const

export interface PathInfo {
  points: Vec[]
  cum: number[]
  total: number
}

export const PATH_INFO: PathInfo[] = PATHS.map((points) => {
  const cum: number[] = [0]
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x
    const dy = points[i].y - points[i - 1].y
    total += Math.hypot(dx, dy)
    cum.push(total)
  }
  return { points, cum, total }
})

/** Point at distance `s` along a path. */
export function samplePath(index: number, s: number): Vec {
  const path = PATH_INFO[index % PATH_INFO.length]
  const clamped = Math.max(0, Math.min(s, path.total))
  for (let i = 1; i < path.points.length; i++) {
    if (clamped <= path.cum[i]) {
      const segLen = path.cum[i] - path.cum[i - 1] || 1
      const t = (clamped - path.cum[i - 1]) / segLen
      const a = path.points[i - 1]
      const b = path.points[i]
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    }
  }
  const last = path.points[path.points.length - 1]
  return { x: last.x, y: last.y }
}

/** Free machine slots on the field (edges of the board, off the walkways). */
export const MACHINE_SLOTS: Vec[] = [
  { x: 84, y: 306 },
  { x: 366, y: 306 },
  { x: 84, y: 468 },
  { x: 366, y: 468 },
  { x: 104, y: 574 },
  { x: 346, y: 574 },
]
