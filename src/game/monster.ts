import { samplePath } from './constants'

export type MonsterType =
  | 'goblin'
  | 'scout'
  | 'orc'
  | 'boss'
  | 'goblin_warrior'
  | 'goblin_wizard'
  | 'undead_knight'

export interface MonsterStats {
  hp: number
  speed: number
  r: number
  damage: number
  score: number
}

/**
 * March speeds are the first pass slowed by about a third (goblin 36 → 24,
 * scout 74 → 50, orc 22 → 15, boss 15 → 10 px/s), so a monster takes long
 * enough to walk down its lane that the player can read the line and line up a
 * flipper shot instead of losing the gate to whatever slipped past.
 *
 * The three elites follow the same rule: the goblin warrior is a slightly
 * slower, much tougher goblin; the wizard walks slowly behind the pack and
 * buffs it; the undead knight is the heaviest walker on the board, slow enough
 * to be a landmark and tough enough that a single shot will not clear it.
 */
const BASE: Record<MonsterType, MonsterStats> = {
  goblin: { hp: 20, speed: 24, r: 13, damage: 4, score: 10 },
  scout: { hp: 12, speed: 50, r: 10, damage: 3, score: 14 },
  orc: { hp: 72, speed: 15, r: 19, damage: 9, score: 32 },
  boss: { hp: 420, speed: 10, r: 30, damage: 26, score: 160 },
  goblin_warrior: { hp: 46, speed: 20, r: 15, damage: 7, score: 24 },
  goblin_wizard: { hp: 34, speed: 17, r: 14, damage: 6, score: 28 },
  undead_knight: { hp: 130, speed: 12, r: 20, damage: 13, score: 52 },
}

export const MONSTER_LABEL: Record<MonsterType, string> = {
  goblin: '고블린',
  scout: '정찰병',
  orc: '오크 브루트',
  boss: '브루트 킹',
  goblin_warrior: '고블린 전사',
  goblin_wizard: '고블린 위자드',
  undead_knight: '언데드 기사',
}

/**
 * How much of a hit's shove a monster actually takes: 0 = immovable, 1 = a
 * plain goblin. The undead knight is plate armour on a dead frame, so it digs
 * its heels in and keeps 50% of the knocking force.
 */
const KNOCKBACK_RESIST: Partial<Record<MonsterType, number>> = {
  undead_knight: 0.5,
}

export function knockbackResist(type: MonsterType): number {
  return KNOCKBACK_RESIST[type] ?? 1
}

/**
 * The wizard's aura: every `WIZARD_CAST_INTERVAL` seconds it plants a ring of
 * magic on the ground and nearby allies walk faster for a short while.
 */
export const WIZARD_CAST_INTERVAL = 2.6
/** How long the cast ring stays lit (renderer reads `castAnim`). */
export const WIZARD_CAST_ANIM = 0.55
/** Reach of the aura, in logical units. */
export const WIZARD_AURA_RADIUS = 110
/** Speed multiplier allies get inside the aura. */
export const WIZARD_BUFF_SPEED = 1.22
/** How long the speed buff lasts after the cast. */
export const WIZARD_BUFF_TIME = 2.4
/** First cast a little after the wizard steps out of the portal. */
export const WIZARD_FIRST_CAST = 1.2

/**
 * Wave scaling: HP grows faster than speed so waves get tense, not unfair.
 * The HP ramp is 0.17 -> 0.13 per wave in the balance pack: by wave 5 it is
 * 1.52x instead of 1.68x base HP, so the raised ball damage keeps pace with
 * the pack instead of falling behind it.
 *
 * Wave 1 is the tutorial beat: every grunt there carries a fifth of its HP
 * (`WAVE_ONE_HP_SCALE`), which puts a goblin at 4 — under the softest possible
 * ball touch (~7.5 at a standing ball, 15 at a neutral 575 px/s) — so the very
 * first touch of the run always kills and the new pierce-on-kill reward shows
 * itself immediately.
 */
export const WAVE_ONE_HP_SCALE = 0.2

export function monsterStats(type: MonsterType, wave: number): MonsterStats {
  const base = BASE[type]
  const hpScale =
    wave <= 1 ? WAVE_ONE_HP_SCALE : 1 + Math.max(0, wave - 1) * 0.13
  // Kept gentler than the HP ramp: the walk should stay readable, so the late
  // waves pressure the gate with numbers and toughness rather than a stampede.
  const speedScale = 1 + Math.max(0, wave - 1) * 0.02
  // One step of gate damage every five waves instead of every four: the late
  // waves still bite, but a wave-9 orc no longer hits for triple.
  const damageScale = 1 + Math.floor(Math.max(0, wave - 1) / 5)
  return {
    hp: Math.round(base.hp * hpScale),
    speed: base.speed * speedScale,
    r: base.r,
    damage: Math.round(base.damage * damageScale),
    score: Math.round(base.score * (1 + Math.max(0, wave - 1) * 0.05)),
  }
}

export interface Monster {
  id: number
  type: MonsterType
  lane: number
  /** Distance travelled along the lane in px. */
  s: number
  speed: number
  hp: number
  maxHp: number
  r: number
  damage: number
  score: number
  x: number
  y: number
  /** Knockback offset (decays), kept out of `s` so lanes stay readable. */
  kx: number
  ky: number
  hitFlash: number
  burnT: number
  /** Freeze/stun from a heavy hit, seconds. */
  stun: number
  alive: boolean
  wobble: number
  /** Wizard only: seconds until the next aura cast. */
  castT: number
  /** Wizard only: seconds the cast pose/ring stays lit. */
  castAnim: number
  /** Seconds of wizard speed buff left on this monster. */
  buffT: number
}

let nextMonsterId = 1

export function resetMonsterIds(): void {
  nextMonsterId = 1
}

export function createMonster(type: MonsterType, lane: number, wave: number, startS = 0): Monster {
  const stats = monsterStats(type, wave)
  const pos = samplePath(lane, startS)
  return {
    id: nextMonsterId++,
    type,
    lane,
    s: startS,
    speed: stats.speed,
    hp: stats.hp,
    maxHp: stats.hp,
    r: stats.r,
    damage: stats.damage,
    score: stats.score,
    x: pos.x,
    y: pos.y,
    kx: 0,
    ky: 0,
    hitFlash: 0,
    burnT: 0,
    stun: 0,
    alive: true,
    wobble: Math.random() * Math.PI * 2,
    castT: type === 'goblin_wizard' ? WIZARD_FIRST_CAST : 0,
    castAnim: 0,
    buffT: 0,
  }
}

export function syncMonsterPosition(monster: Monster): void {
  const pos = samplePath(monster.lane, monster.s)
  monster.x = pos.x
  monster.y = pos.y
}
