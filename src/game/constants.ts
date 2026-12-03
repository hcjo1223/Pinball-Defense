import type { Vec } from './geometry'

/** Logical board resolution. The canvas is always drawn in these units. */
export const W = 450
export const H = 800

/** Playfield walls (the ball bounces inside). */
export const PLAY = { left: 20, right: 430, top: 34 }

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
  /**
   * Bottom end of the lane's inner wall. It sits below the lane floor, so the
   * wall runs past the point where the lower-right ramp leans into it
   * (`RAMP_RIGHT.ay` = 666.375) and the two always meet without a gap.
   */
  baseY: 674,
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

/**
 * The playfield, measured by the surfaces the ball actually touches.
 *
 * The board is 450 wide, but 40 of those units are the plunger lane. The ball
 * plays between the left wall (`PLAY.left` = 20) and the field-facing face of
 * the lane wall (`LANE.innerX - WALL_R` = 388.5), so the play area's centre is
 * 204.25 — not the board's 225. Everything the player sees mirror-symmetric
 * (gate, portal, walkways, flippers, ramps, machine sockets) is hung off
 * `FIELD_CX`, so the field reads as an even left/right half with the lane
 * standing outside it.
 */
export const FIELD_RIGHT = LANE.innerX - WALL_R
export const FIELD_CX = (PLAY.left + FIELD_RIGHT) / 2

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
export const GATE = { cx: FIELD_CX, top: 736, bottom: 800, halfW: 45 }
/** Gate posts: the ramps run into these, and the drain sits between them. */
export const GATE_POST_LEFT = GATE.cx - GATE.halfW
export const GATE_POST_RIGHT = GATE.cx + GATE.halfW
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

/** Monster spawn point at the top of the playfield, on the centre line. */
export const SPAWN: Vec = { x: FIELD_CX, y: 104 }

/**
 * Monster release rate against the base pacing: the gap between spawns is
 * 1 / SPAWN_RATE of the base gap. At 1.2 (the earlier pass) the queue emptied
 * ~17% sooner and the field flooded; 0.85 stretches each gap to ~1.18x the
 * base — about 1.41x the breathing room of 1.2 — so the player can line up a
 * shot between packs. Walk speed (the PR #5 balance) is untouched.
 */
export const SPAWN_RATE = 0.85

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
 * The two lower ramps, measured from the flipper pivots.
 *
 * The gentle-ramp pass flattened the drop into the paddles: the old ramps fell
 * at ~42° (160 x 144 on the left), which sent the ball onto the flipper faster
 * than a shot could be lined up. Both ramps now run 1:2 — 26.6° — and pass
 * exactly through their pivot, so the ball slides down at tan(26.6°) = 0.5 of
 * gravity (~670 px/s²) instead of 0.67 (~1000 px/s²) and arrives about a
 * quarter slower, with a much longer read on the line.
 *
 * Since the symmetric-field pass both ramps are one measurement mirrored in
 * `FIELD_CX`: same length (139.25 horizontally), same 26.6° slope, and the same
 * drop to the gate posts at `FIELD_CX ± GATE.halfW`:
 *
 * Left:  (20, 666.375) -> (159.25, 736) through the left pivot (119.25, 716).
 * Right: (388.5, 666.375) -> (249.25, 736) through the right pivot (289.25, 716).
 *
 * `tiles.ts` paints the castle bulk from these same two segments, so the
 * masonry and the surface the ball rolls on can never drift apart.
 */
export const RAMP_SLOPE = 0.5
export const RAMP_LEFT = {
  ax: PLAY.left,
  ay: GATE.top - (GATE_POST_LEFT - PLAY.left) * RAMP_SLOPE,
  bx: GATE_POST_LEFT,
  by: GATE.top,
}
export const RAMP_RIGHT = {
  ax: FIELD_RIGHT,
  ay: GATE.top - (FIELD_RIGHT - GATE_POST_RIGHT) * RAMP_SLOPE,
  bx: GATE_POST_RIGHT,
  by: GATE.top,
}

/**
 * Stone walls of the lower castle. The ramps run straight from the outer walls
 * to the gate posts, so the only way out of the field is the drain between the
 * flipper tips in front of the gate.
 */
export const WALLS: WallSeg[] = [
  // lower-left ramp: outer wall -> gate post
  { ...RAMP_LEFT, r: WALL_R },
  // gate posts: keep the drained ball between the posts under the wall
  { ax: GATE_POST_LEFT, ay: GATE.top, bx: GATE_POST_LEFT, by: 812, r: 4 },
  // lower-right ramp: lane wall base -> gate post
  { ...RAMP_RIGHT, r: WALL_R },
  { ax: GATE_POST_RIGHT, ay: GATE.top, bx: GATE_POST_RIGHT, by: 812, r: 4 },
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

/**
 * Flippers sit 16 units lower and rest almost level with the new ramps (21°
 * against the ramp's 26.6°), so the ball settles onto the rubber and stays
 * put for the shot instead of skidding off the tip. The tips still meet in
 * front of the gate with a one-ball drain between them, and both pivots sit the
 * same 85 units either side of `FIELD_CX`, exactly on their ramp.
 */
export const FLIPPER_PIVOT_X = 85
export const FLIPPER_LEFT = {
  pivot: { x: FIELD_CX - FLIPPER_PIVOT_X, y: 716 },
  length: 71,
  thickness: 15,
  restAngle: 0.42,
  activeAngle: -0.76,
}

export const FLIPPER_RIGHT = {
  pivot: { x: FIELD_CX + FLIPPER_PIVOT_X, y: 716 },
  length: 71,
  thickness: 15,
  restAngle: Math.PI - 0.42,
  activeAngle: Math.PI + 0.76,
}

/**
 * Monster walkways: centre lane plus mirrored side lanes.
 *
 * Each walkway is written as an offset from `FIELD_CX`, and the right lane is
 * the left one negated, so the three lanes are a perfect mirror pair around the
 * playfield's centre line by construction (checked in `tests/layout.test.ts`).
 */
const CENTER_PATH_DX = [0, 0, 0, 0, 0, 0, 0]
const CENTER_PATH_Y = [104, 186, 262, 404, 520, 640, 744]
const SIDE_PATH_DX = [0, -39, -77, -85, -81, -57, -21, 0]
const SIDE_PATH_Y = [104, 156, 232, 344, 452, 556, 672, 744]

const walkway = (dx: number[], ys: number[]): Vec[] =>
  ys.map((y, i) => ({ x: FIELD_CX + dx[i], y }))

export const PATHS: Vec[][] = [
  walkway(CENTER_PATH_DX, CENTER_PATH_Y),
  walkway(SIDE_PATH_DX, SIDE_PATH_Y),
  walkway(
    SIDE_PATH_DX.map((dx) => -dx),
    SIDE_PATH_Y,
  ),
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

/**
 * Free machine slots, stacked in three tiers instead of two edge columns.
 *
 * Top: the two corners just under the portal, where a launched ball lands.
 * Middle: just outside the side walkways, so a shot through the pack crosses
 * one. Lower: inboard, above the flippers, so the ball keeps meeting hardware
 * on its way down. Every slot is at least a machine radius clear of the three
 * walkways (checked in `tests/layout.test.ts`), so the crowd never walks
 * through the housing. Each tier is one offset from `FIELD_CX` used on both
 * sides, so the six sockets are an exact left/right mirror.
 */
const SLOT_TIERS = [
  { dx: 139, y: 200 },
  { dx: 133, y: 392 },
  { dx: 93, y: 580 },
]

export const MACHINE_SLOTS: Vec[] = SLOT_TIERS.flatMap(({ dx, y }) => [
  { x: FIELD_CX - dx, y },
  { x: FIELD_CX + dx, y },
])
