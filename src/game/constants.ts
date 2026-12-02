import type { Vec } from './geometry'

/** Logical board resolution. The canvas is always drawn in these units. */
export const W = 450
export const H = 800

/** Playfield walls (the ball bounces inside). */
export const PLAY = { left: 20, right: 430, top: 34 }

export const GRAVITY = 1500
export const MAX_BALL_SPEED = 1270
export const BALL_BASE_R = 8.5
/**
 * Slightly raised to offset the slower table the softer walls leave behind, and
 * raised again (12 -> 15) in the balance pack: one clean flipper shot should
 * take out an early goblin without a second pass.
 */
export const BALL_BASE_DAMAGE = 15

/**
 * Restitution of the board's static surfaces. Kept deliberately low: the ball
 * should carry its arcs instead of firing off every wall, so the player can
 * read the line and set up the next flipper shot.
 */
export const WALL_BOUNCE = {
  /** Left/right outer walls. */
  side: 0.48,
  /** Top wall. */
  top: 0.42,
  /** Castle stone (ramps, lane wall, arch). */
  stone: 0.35,
  /** One-way gate at the plunger mouth. */
  gate: 0.35,
}

/** How much of a monster hit comes back (0.9 used to make the ball ricochet). */
export const MONSTER_BOUNCE = 0.55

/** Machine housing restitution and the extra kick a bumper adds. */
export const MACHINE_BOUNCE = 0.45
export const BUMPER_KICK = 175

/** Restitutions of a flipper that is resting (soft catch) and swinging up. */
export const FLIPPER_REST_BOUNCE = 0.16
export const FLIPPER_SWING_BOUNCE = 0.28

/** Castle gate sits at the bottom centre; monsters walk down into it. */
export const GATE = { cx: 225, top: 736, bottom: 800, halfW: 45 }
export const GATE_MAX_HP = 100
/**
 * Gate damage when the last permanent ball drains. A drain is free: the lost
 * ball is already the cost, and the castle never takes the hit for it.
 */
export const DRAIN_PENALTY = 0
/**
 * Gate damage for a permanent ball lost while another permanent ball is still
 * on the field. Also zero — no drain, in any ball count, ever damages the gate.
 */
export const DRAIN_PENALTY_MULTIBALL = 0
/** Gate HP restored automatically when a boss wave is cleared. */
export const BOSS_CLEAR_REPAIR = 15
export const RESPAWN_DELAY = 1.15
/** Gap between the shots that top a multiball back up to its full count. */
export const MULTIBALL_RESPAWN_DELAY = 0.7

/** Monster spawn point at the top of the board. */
export const SPAWN: Vec = { x: 225, y: 104 }

/**
 * Monster release rate against the base pacing: the gap between spawns is
 * 1 / SPAWN_RATE of the base gap. At 1.2 (the earlier pass) the queue emptied
 * ~17% sooner and the field flooded; 0.85 stretches each gap to ~1.18x the
 * base — about 1.41x the breathing room of 1.2 — so the player can line up a
 * shot between packs. Walk speed (the PR #5 balance) is untouched.
 */
export const SPAWN_RATE = 0.85

/**
 * Every castle wall is a capsule of this radius, and the stone art is painted
 * to the same surface, so what the player sees is exactly what the ball hits.
 */
export const WALL_R = 5.5

export interface WallSeg {
  ax: number
  ay: number
  bx: number
  by: number
  r: number
}

/**
 * The plunger (shooter) lane: a narrow channel along the right edge, walled off
 * from the playfield by the inner wall. The shot climbs the lane, hits the arch
 * over the mouth, and drops into the top-right of the field.
 */
export const LANE = {
  /** Centreline of the lane's inner wall (the field's right boundary). */
  innerX: 394,
  /** Ball centre line inside the lane. */
  cx: 415,
  /** Top end of the inner wall: the one-way mouth opens above this. */
  mouthY: 140,
  /** Where the inner wall meets the lower-right ramp. */
  baseY: 624,
  /** Lane floor (spring base) and the spring plate the ball rests on. */
  floorY: 624,
  plateY: 598,
  /** Spring compression before the shot, in logical units. */
  squash: 11,
  /**
   * Muzzle speed of a full plunger shot. It has to clear the ~470 px climb to
   * the arch (about 1190 px/s at this gravity) even at the 0.94 power the
   * automatic re-shots use, so it sits just over MAX_BALL_SPEED.
   */
  speed: 1320,
}

/** Arch ceiling over the lane mouth: quarter ellipse, top wall -> outer wall. */
export const ARCH: Vec[] = (() => {
  const cx = 322
  const cy = 104
  const rx = PLAY.right - cx
  const ry = cy - PLAY.top
  const points: Vec[] = []
  const steps = 6
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2)
    points.push({ x: cx + rx * Math.sin(a), y: cy - ry * Math.cos(a) })
  }
  return points
})()

/**
 * One-way gate across the lane mouth. `nx`/`ny` point into the playfield: the
 * gate only collides with a ball that is moving back toward the lane.
 */
export const LANE_GATE = {
  ax: LANE.innerX - 3,
  ay: LANE.mouthY - 2,
  bx: LANE.innerX - 3,
  by: 58,
  r: 4,
  nx: -1,
  ny: 0,
}

const archWalls: WallSeg[] = ARCH.slice(1).map((point, index) => ({
  ax: ARCH[index].x,
  ay: ARCH[index].y,
  bx: point.x,
  by: point.y,
  r: WALL_R,
}))

/**
 * Stone walls of the lower castle. The ramps run straight from the outer walls
 * to the gate posts, so the only way out of the field is the drain between the
 * flipper tips in front of the gate.
 */
export const WALLS: WallSeg[] = [
  // lower-left ramp: outer wall -> gate post
  { ax: PLAY.left, ay: 592, bx: 180, by: 736, r: WALL_R },
  // gate posts: keep the drained ball between the posts under the wall
  { ax: 180, ay: 736, bx: 180, by: 812, r: 4 },
  // lower-right ramp: lane wall base -> gate post
  { ax: LANE.innerX, ay: LANE.baseY, bx: 270, by: 736, r: WALL_R },
  { ax: 270, ay: 736, bx: 270, by: 812, r: 4 },
  // plunger lane inner wall
  { ax: LANE.innerX, ay: LANE.baseY, bx: LANE.innerX, by: LANE.mouthY, r: WALL_R },
  // plunger lane floor (the spring base)
  {
    ax: LANE.innerX + WALL_R,
    ay: LANE.floorY + WALL_R,
    bx: PLAY.right,
    by: LANE.floorY + WALL_R,
    r: WALL_R,
  },
  // arch over the lane mouth
  ...archWalls,
]

/** Vertical offset the spring is pushed down while charging, in seconds. */
export const PLUNGER_CHARGE = 0.14
export const PLUNGER_RECOIL = 0.2

export const FLIPPER_LEFT = {
  pivot: { x: 140, y: 700 },
  length: 77,
  thickness: 15,
  restAngle: 0.56,
  activeAngle: -0.62,
}

export const FLIPPER_RIGHT = {
  pivot: { x: 310, y: 700 },
  length: 77,
  thickness: 15,
  restAngle: Math.PI - 0.56,
  activeAngle: Math.PI + 0.62,
}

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
    { x: 260, y: 156 },
    { x: 296, y: 232 },
    { x: 304, y: 344 },
    { x: 300, y: 452 },
    { x: 276, y: 556 },
    { x: 242, y: 672 },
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
  { x: 350, y: 306 },
  { x: 84, y: 468 },
  { x: 350, y: 468 },
  { x: 104, y: 574 },
  { x: 340, y: 574 },
]
