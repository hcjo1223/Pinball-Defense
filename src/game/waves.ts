import { LANE_NAMES, PATH_INFO, SPAWN_RATE } from './constants'
import type { MonsterType } from './monster'
import type { RNG } from './rng'

export interface SpawnEntry {
  /** Seconds after the wave starts. */
  at: number
  type: MonsterType
  lane: number
}

export const BOSS_INTERVAL = 5
export const MAX_WAVE_MONSTERS = 40

/** Base seconds between two spawns, tightened by the wave and by SPAWN_RATE. */
export const SPAWN_GAP_BASE = 1.15
/** How much each wave shaves off the gap before SPAWN_RATE is applied. */
export const SPAWN_GAP_PER_WAVE = 0.045
/** Floor of the base gap: from here on the pack is already a flood. */
export const SPAWN_GAP_MIN = 0.4
/** Seconds after the wave starts before the first monster steps out. */
export const SPAWN_INTRO = 1.1

/**
 * Gap between the spawns of a wave, before the random jitter. The base pacing
 * is divided by SPAWN_RATE (0.85), so spawns land 1/0.85 = 1.18x apart: about
 * 18% more room than the base pacing and 1.41x the room of the 1.2 trial,
 * letting the player set up a shot between packs.
 */
export function spawnGap(wave: number): number {
  return Math.max(SPAWN_GAP_MIN, SPAWN_GAP_BASE - wave * SPAWN_GAP_PER_WAVE) / SPAWN_RATE
}

export function isBossWave(wave: number): boolean {
  return wave > 0 && wave % BOSS_INTERVAL === 0
}

/**
 * When each elite joins the march. The warrior is the first step up (wave 2),
 * the wizard follows and turns the pack into a moving buff (wave 3), and the
 * undead knight arrives as the wave-4 wall the player has to plan around.
 */
export const ELITE_FROM_WAVE: Record<'goblin_warrior' | 'goblin_wizard' | 'undead_knight', number> = {
  goblin_warrior: 2,
  goblin_wizard: 3,
  undead_knight: 4,
}

/**
 * Picks the type of one spawn. The bands are read top-down, so an elite only
 * appears from its own wave on and the plain goblin fills whatever is left.
 * The orc keeps a band close to its old 18% share; the warrior and wizard take
 * slices out of the old scout band, which keeps the lane crowded with bodies
 * rather than sprinters.
 */
export function rollMonsterType(wave: number, roll: number): MonsterType {
  if (wave >= ELITE_FROM_WAVE.undead_knight && roll < 0.06) return 'undead_knight'
  if (wave >= ELITE_FROM_WAVE.goblin_wizard && roll < 0.14) return 'goblin_wizard'
  if (wave >= 3 && roll < 0.3) return 'orc'
  if (wave >= ELITE_FROM_WAVE.goblin_warrior && roll < 0.46) return 'goblin_warrior'
  if (wave >= 2 && roll < 0.68) return 'scout'
  return 'goblin'
}

/** Wave composition: crowd grows with the wave, boss every 5th. */
export function buildWave(wave: number, rng: RNG): SpawnEntry[] {
  const boss = isBossWave(wave)
  // 1.6 per wave (was 1.7): a couple of bodies fewer by the mid game, which
  // together with the gentler gate damage ramp is the "slightly easier" dial.
  let count = Math.min(MAX_WAVE_MONSTERS, 6 + Math.floor(wave * 1.6))
  if (boss) count = Math.max(4, Math.round(count * 0.55))

  const entries: SpawnEntry[] = []
  let t = SPAWN_INTRO
  for (let i = 0; i < count; i++) {
    const type = rollMonsterType(wave, rng.next())
    entries.push({ at: t, type, lane: rng.int(0, PATH_INFO.length - 1) })
    t += spawnGap(wave) * rng.range(0.72, 1.3)
  }

  if (boss) {
    // Boss walks the centre lane and arrives after the first third of the pack.
    entries.splice(Math.floor(entries.length / 3), 0, { at: 2.4, type: 'boss', lane: 0 })
  }

  return entries.sort((a, b) => a.at - b.at)
}

export function waveLabel(wave: number): string {
  return isBossWave(wave) ? `${wave} (BOSS)` : `${wave}`
}

export function laneName(lane: number): string {
  return LANE_NAMES[lane % LANE_NAMES.length]
}
