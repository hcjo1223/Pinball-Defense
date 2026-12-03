import { describe, expect, it } from 'vitest'
import { FIELD_CX, PATH_INFO, SPAWN_RATE, samplePath } from '../src/game/constants'
import { monsterStats } from '../src/game/monster'
import { RNG } from '../src/game/rng'
import {
  BOSS_INTERVAL,
  buildWave,
  isBossWave,
  laneName,
  MAX_WAVE_MONSTERS,
  SPAWN_GAP_BASE,
  SPAWN_GAP_MIN,
  SPAWN_GAP_PER_WAVE,
  SPAWN_INTRO,
  spawnGap,
} from '../src/game/waves'

describe('buildWave', () => {
  it('starts with goblins only and a small pack', () => {
    const wave = buildWave(1, new RNG(11))
    expect(wave.length).toBeGreaterThanOrEqual(6)
    expect(wave.every((entry) => entry.type === 'goblin')).toBe(true)
  })

  it('schedules spawns in non-decreasing time order, after a short intro', () => {
    const wave = buildWave(4, new RNG(7))
    expect(wave[0].at).toBeGreaterThan(0)
    for (let i = 1; i < wave.length; i++) {
      expect(wave[i].at).toBeGreaterThanOrEqual(wave[i - 1].at)
    }
  })

  it('mixes scouts and orcs as waves progress', () => {
    const types = new Set(buildWave(6, new RNG(3)).map((entry) => entry.type))
    expect(types.has('scout')).toBe(true)
    expect(types.has('orc')).toBe(true)
  })

  it('grows the crowd with the wave but stays capped', () => {
    const early = buildWave(1, new RNG(5)).length
    const late = buildWave(12, new RNG(5)).length
    expect(late).toBeGreaterThan(early)
    expect(buildWave(60, new RNG(5)).length).toBeLessThanOrEqual(MAX_WAVE_MONSTERS)
  })

  it('puts exactly one boss in every 5th wave', () => {
    for (let w = 1; w <= 20; w++) {
      const bosses = buildWave(w, new RNG(w * 13)).filter((e) => e.type === 'boss')
      expect(bosses.length).toBe(isBossWave(w) ? 1 : 0)
    }
    expect(BOSS_INTERVAL).toBe(5)
    expect(isBossWave(0)).toBe(false)
  })

  it('keeps every lane inside the board paths', () => {
    for (const entry of buildWave(8, new RNG(99))) {
      expect(entry.lane).toBeGreaterThanOrEqual(0)
      expect(entry.lane).toBeLessThan(PATH_INFO.length)
    }
  })

  it('is deterministic for a seed', () => {
    const a = buildWave(7, new RNG(2024))
    const b = buildWave(7, new RNG(2024))
    expect(a).toEqual(b)
  })
})

describe('spawn pacing', () => {
  it('releases monsters 15% slower than the base pacing', () => {
    expect(SPAWN_RATE).toBe(0.85)
    for (const wave of [1, 3, 7, 12]) {
      const base = Math.max(SPAWN_GAP_MIN, SPAWN_GAP_BASE - wave * SPAWN_GAP_PER_WAVE)
      // gap stretched to 1/0.85 = 1.176x, i.e. monsters arrive 15% less often
      expect(spawnGap(wave)).toBeCloseTo(base / SPAWN_RATE, 6)
      expect(spawnGap(wave) / base).toBeCloseTo(1.1765, 3)
    }
    // the floor is stretched by the same factor
    expect(spawnGap(60)).toBeCloseTo(SPAWN_GAP_MIN / SPAWN_RATE, 6)
  })

  it('gives the early waves a relaxed, readable tempo', () => {
    // Wave 1 ~1.30 s, wave 5 ~1.09 s, and even the late-wave floor ~0.47 s:
    // 1.41x the gap of the 1.2 pass, enough to aim a shot between packs.
    expect(spawnGap(1)).toBeCloseTo(1.3, 2)
    expect(spawnGap(5)).toBeCloseTo(1.09, 2)
    expect(spawnGap(60)).toBeCloseTo(0.4706, 3)
    expect(spawnGap(1) * SPAWN_RATE).toBeCloseTo(SPAWN_GAP_BASE - SPAWN_GAP_PER_WAVE, 6)
  })

  it('keeps the intro grace and stretches every gap of a built wave', () => {
    const wave = 8
    const entries = buildWave(wave, new RNG(4242))
    expect(entries[0].at).toBe(SPAWN_INTRO)

    const gap = spawnGap(wave)
    const gaps: number[] = []
    for (let i = 1; i < entries.length; i++) gaps.push(entries[i].at - entries[i - 1].at)
    // every gap sits inside the 0.72..1.3 jitter window around the relaxed gap
    for (const g of gaps) {
      expect(g).toBeLessThanOrEqual(gap * 1.3 + 1e-6)
      expect(g).toBeGreaterThanOrEqual(gap * 0.72 - 1e-6)
    }
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
    expect(mean).toBeCloseTo(gap * 1.01, 1)
    // fewer monsters per second than the base pacing (SPAWN_RATE < 1)
    expect(mean * SPAWN_RATE).toBeLessThan(gap)
  })

  it('takes longer to empty the queue than the old 1.2x pacing', () => {
    const entries = buildWave(10, new RNG(77))
    const span = entries[entries.length - 1].at - entries[0].at
    const oldGap = Math.max(SPAWN_GAP_MIN, SPAWN_GAP_BASE - 10 * SPAWN_GAP_PER_WAVE) / 1.2
    const newGap = spawnGap(10)
    // roughly 41% more seconds between the first and last spawn of the pack
    expect(newGap / oldGap).toBeCloseTo(1.4118, 3)
    expect(span).toBeGreaterThan((entries.length - 1) * newGap * 0.72 - 1e-6)
    expect(span).toBeLessThan((entries.length - 1) * newGap * 1.3 + 1e-6)
  })
})

describe('monsterStats', () => {
  it('scales hp and speed with the wave', () => {
    const base = monsterStats('orc', 1)
    const later = monsterStats('orc', 6)
    expect(later.hp).toBeGreaterThan(base.hp)
    expect(later.speed).toBeGreaterThan(base.speed)
    expect(later.damage).toBeGreaterThanOrEqual(base.damage)
  })

  it('keeps the archetypes distinct', () => {
    expect(monsterStats('boss', 1).hp).toBeGreaterThan(monsterStats('orc', 1).hp)
    expect(monsterStats('scout', 1).speed).toBeGreaterThan(monsterStats('goblin', 1).speed)
    expect(monsterStats('goblin', 1).damage).toBeLessThan(monsterStats('orc', 1).damage)
  })
})

describe('samplePath', () => {
  it('clamps to the ends of the lane', () => {
    const start = samplePath(0, -50)
    const end = samplePath(0, 100000)
    expect(start.x).toBeCloseTo(PATH_INFO[0].points[0].x)
    expect(end.x).toBeCloseTo(FIELD_CX)
    expect(end.y).toBeCloseTo(744)
  })

  it('walks the polyline at the requested distance', () => {
    const mid = samplePath(0, PATH_INFO[0].total / 2)
    expect(mid.y).toBeGreaterThan(200)
    expect(mid.y).toBeLessThan(744)
  })

  it('names lanes for debug output', () => {
    expect(laneName(0)).toBe('중앙')
    expect(laneName(1)).toBe('좌측')
    expect(laneName(2)).toBe('우측')
  })
})
