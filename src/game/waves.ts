import { LANE_NAMES, PATH_INFO } from './constants'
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

export function isBossWave(wave: number): boolean {
  return wave > 0 && wave % BOSS_INTERVAL === 0
}

/** Wave composition: crowd grows with the wave, boss every 5th. */
export function buildWave(wave: number, rng: RNG): SpawnEntry[] {
  const boss = isBossWave(wave)
  let count = Math.min(MAX_WAVE_MONSTERS, 6 + Math.floor(wave * 1.7))
  if (boss) count = Math.max(4, Math.round(count * 0.55))

  const entries: SpawnEntry[] = []
  let t = 1.1
  for (let i = 0; i < count; i++) {
    let type: MonsterType = 'goblin'
    const roll = rng.next()
    if (wave >= 3 && roll < 0.18) type = 'orc'
    else if (wave >= 2 && roll < 0.58) type = 'scout'
    entries.push({ at: t, type, lane: rng.int(0, PATH_INFO.length - 1) })
    const gap = Math.max(0.4, 1.15 - wave * 0.045)
    t += gap * rng.range(0.72, 1.3)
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
