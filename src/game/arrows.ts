/**
 * The arrow system.
 *
 * Three things loose arrows on the field, and the player feels all three from
 * the first wave without buying anything:
 *
 * - a flipper shot (the ball leaving the rubber),
 * - a wall bounce (any outer wall or castle ramp),
 * - the ballista tower, which fires on its own clock.
 *
 * Arrows are simulated in the world (`World.updateArrows`) and drawn by the
 * renderer as a pixel shaft with a trail, so nothing here touches the canvas.
 * Upgrades raise the count (`arrowVolley`), the punch (`arrowPower`) and how
 * many bodies one arrow passes through (`arrowPierce`).
 */

export type ArrowSource = 'flipper' | 'wall' | 'ballista'

export interface Arrow {
  x: number
  y: number
  vx: number
  vy: number
  damage: number
  /** Extra bodies the arrow still passes through (0 = it stops on the first). */
  pierce: number
  life: number
  maxLife: number
  source: ArrowSource
  /** Ids already hit, so a slow arrow cannot damage the same body twice. */
  hits: Set<number>
  /** Recent positions for the trail (oldest first). */
  trail: { x: number; y: number }[]
}

/** Flight speed, px/s. Faster than most balls so a shot reads as a shot. */
export const ARROW_SPEED = 900
/** Seconds before a stray arrow is cleaned up. */
export const ARROW_LIFE = 1.4
/** Collision radius of an arrow head. */
export const ARROW_RADIUS = 4.5
/**
 * Damage of one plain arrow. Kept to a support layer on purpose: the ball is
 * still the main gun, so a volley reads as a bonus rather than the game
 * playing itself (a first pass at 22 carried ~70% of all damage).
 */
export const ARROW_BASE_DAMAGE = 14
/** Extra damage per `화살 강화` stack (+35%). */
export const ARROW_DAMAGE_PER_STACK = 0.35
/** Speed handed to a monster's knockback impulse when an arrow lands. */
export const ARROW_KNOCK_SPEED = 340
/** Minimum gap between the arrows a flipper shot and a wall bounce release. */
export const FLIPPER_ARROW_COOLDOWN = 0.9
export const WALL_ARROW_COOLDOWN = 1.3
/** Angular gap between the arrows of one volley. */
export const ARROW_SPREAD = 0.13
/** Hard cap on live arrows, so a maxed board can never flood the field. */
export const MAX_ARROWS = 64

export interface ArrowTuning {
  count: number
  damage: number
  pierce: number
}

/** Volley shape the player currently owns, from the run's modifiers. */
export function arrowTuning(mods: {
  arrowVolley?: number
  arrowPower?: number
  arrowPierce?: number
}): ArrowTuning {
  const volley = Math.max(0, Math.round(mods.arrowVolley ?? 0))
  const power = Math.max(0, Math.round(mods.arrowPower ?? 0))
  const pierce = Math.max(0, Math.round(mods.arrowPierce ?? 0))
  return {
    count: 1 + volley,
    damage: ARROW_BASE_DAMAGE * Math.pow(1 + ARROW_DAMAGE_PER_STACK, power),
    pierce,
  }
}

export function createArrow(
  x: number,
  y: number,
  angle: number,
  damage: number,
  pierce: number,
  source: ArrowSource,
  speed = ARROW_SPEED,
): Arrow {
  return {
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    damage,
    pierce: Math.max(0, pierce),
    life: ARROW_LIFE,
    maxLife: ARROW_LIFE,
    source,
    hits: new Set<number>(),
    trail: [],
  }
}
