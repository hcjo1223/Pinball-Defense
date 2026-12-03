/**
 * The arrow system.
 *
 * Arrows are a support layer the player has to earn:
 *
 * - `플리퍼 화살` (the flipper skill) — a ball leaving the rubber looses a volley
 *   along the line it was thrown on,
 * - `벽면 화살` (the wall skill) — a ball bouncing off stone looses a volley along
 *   the line it bounced away on,
 * - the ballista tower, a machine that fires on its own clock.
 *
 * Neither player-driven volley aims: a flipper or wall volley flies straight out
 * on the ball's post-impact velocity, so the player's shot decides the line and
 * a volley is a reward for reading the table rather than an auto-aim turret.
 * Only the ballista, a bought turret, picks its target.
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
/**
 * Gap between the arrows a flipper shot and a wall bounce release, at the first
 * skill stack. A second stack tightens both clocks (see the interval helpers),
 * which is what makes the skill worth taking twice.
 */
export const FLIPPER_ARROW_COOLDOWN = 0.9
export const WALL_ARROW_COOLDOWN = 1.3
/** Each extra stack multiplies the gap by this (0.9 -> 0.63 / 1.3 -> 0.91). */
export const ARROW_COOLDOWN_PER_STACK = 0.7

/** Release gap of a flipper volley at the given skill stacks (0 = no skill). */
export function flipperArrowInterval(stacks: number): number {
  if (stacks <= 0) return Infinity
  return FLIPPER_ARROW_COOLDOWN * Math.pow(ARROW_COOLDOWN_PER_STACK, stacks - 1)
}

/** Release gap of a wall volley at the given skill stacks (0 = no skill). */
export function wallArrowInterval(stacks: number): number {
  if (stacks <= 0) return Infinity
  return WALL_ARROW_COOLDOWN * Math.pow(ARROW_COOLDOWN_PER_STACK, stacks - 1)
}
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
