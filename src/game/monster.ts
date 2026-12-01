import { samplePath } from './constants'

export type MonsterType = 'goblin' | 'scout' | 'orc' | 'boss'

export interface MonsterStats {
  hp: number
  speed: number
  r: number
  damage: number
  score: number
}

const BASE: Record<MonsterType, MonsterStats> = {
  goblin: { hp: 20, speed: 36, r: 13, damage: 4, score: 10 },
  scout: { hp: 12, speed: 74, r: 10, damage: 3, score: 14 },
  orc: { hp: 72, speed: 22, r: 19, damage: 9, score: 32 },
  boss: { hp: 420, speed: 15, r: 30, damage: 26, score: 160 },
}

export const MONSTER_LABEL: Record<MonsterType, string> = {
  goblin: '고블린',
  scout: '정찰병',
  orc: '오크 브루트',
  boss: '브루트 킹',
}

/** Wave scaling: HP grows faster than speed so waves get tense, not unfair. */
export function monsterStats(type: MonsterType, wave: number): MonsterStats {
  const base = BASE[type]
  const hpScale = 1 + Math.max(0, wave - 1) * 0.17
  const speedScale = 1 + Math.max(0, wave - 1) * 0.024
  const damageScale = 1 + Math.floor(Math.max(0, wave - 1) / 4)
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
  }
}

export function syncMonsterPosition(monster: Monster): void {
  const pos = samplePath(monster.lane, monster.s)
  monster.x = pos.x
  monster.y = pos.y
}
