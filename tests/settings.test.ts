import { describe, expect, it, vi } from 'vitest'
import { Game, FIXED_STEP } from '../src/game/game'
import {
  DEFAULT_RECORDS,
  DEFAULT_SETTINGS,
  LEGACY_MUTE_KEY,
  RECORDS_KEY,
  SETTINGS_KEY,
  SettingsStore,
  loadRecords,
  loadSettings,
  normalizeRecords,
  normalizeSettings,
  resolveStorage,
  saveRecords,
  saveSettings,
  type StorageLike,
} from '../src/game/settings'

/** The smallest thing that behaves like localStorage, without a browser. */
class MemoryStorage implements StorageLike {
  map = new Map<string, string>()
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value))
  }
  removeItem(key: string): void {
    this.map.delete(key)
  }
}

/** Empties a wave and runs out the one-second victory beat. */
function clearWave(game: Game): void {
  game.world.spawnQueue = []
  game.world.monsters = []
  game.update(1 / 60)
  for (let t = 0; t < 1.05; t += 1 / 60) game.update(1 / 60)
}

describe('settings', () => {
  it('falls back to the defaults without a storage', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(() => saveSettings(DEFAULT_SETTINGS, null)).not.toThrow()
    expect(resolveStorage()).toBeNull()
  })

  it('round-trips every option through storage', () => {
    const storage = new MemoryStorage()
    const values = { sfxOn: false, volume: 35, shake: false, popups: false }
    saveSettings(values, storage)
    expect(loadSettings(storage)).toEqual(values)
  })

  it('coerces junk and out-of-range volumes into a playable setting', () => {
    expect(normalizeSettings({ volume: 140 })).toMatchObject({ volume: 100 })
    expect(normalizeSettings({ volume: -20 })).toMatchObject({ volume: 0 })
    expect(normalizeSettings({ volume: Number.NaN })).toMatchObject({ volume: DEFAULT_SETTINGS.volume })
    expect(normalizeSettings({ volume: 42.6 })).toMatchObject({ volume: 43 })
    expect(normalizeSettings({ sfxOn: 'yes', shake: 0, popups: null })).toEqual(DEFAULT_SETTINGS)
  })

  it('survives a corrupt record', () => {
    const storage = new MemoryStorage()
    storage.setItem(SETTINGS_KEY, '{not json')
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS)
  })

  it('migrates the mute toggle written by older builds', () => {
    const storage = new MemoryStorage()
    storage.setItem(LEGACY_MUTE_KEY, '1')
    expect(loadSettings(storage)).toEqual({ ...DEFAULT_SETTINGS, sfxOn: false })
    // once a settings record exists it wins over the legacy key
    storage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, sfxOn: true }))
    expect(loadSettings(storage).sfxOn).toBe(true)
  })

  it('keeps the legacy key in step so an older build still respects the mute', () => {
    const storage = new MemoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, sfxOn: false }, storage)
    expect(storage.getItem(LEGACY_MUTE_KEY)).toBe('1')
    saveSettings({ ...DEFAULT_SETTINGS, sfxOn: true }, storage)
    expect(storage.getItem(LEGACY_MUTE_KEY)).toBe('0')
  })

  it('patches one value at a time, persists it and tells every listener', () => {
    const storage = new MemoryStorage()
    const store = new SettingsStore(storage)
    const listener = vi.fn()
    store.subscribe(listener)

    expect(store.values).toEqual(DEFAULT_SETTINGS)
    store.patch({ volume: 55 })
    expect(store.values.volume).toBe(55)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(loadSettings(storage).volume).toBe(55)
    // a patch keeps the untouched options
    expect(loadSettings(storage).shake).toBe(true)
  })

  it('resets every option to its default', () => {
    const storage = new MemoryStorage()
    const store = new SettingsStore(storage)
    store.patch({ sfxOn: false, volume: 5, shake: false, popups: false })
    expect(store.reset()).toEqual(DEFAULT_SETTINGS)
    expect(store.values).toEqual(DEFAULT_SETTINGS)
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS)
  })
})

describe('records', () => {
  it('starts empty and ignores nonsense', () => {
    const storage = new MemoryStorage()
    expect(loadRecords(storage)).toEqual(DEFAULT_RECORDS)
    expect(normalizeRecords({ bestScore: -5, bestWave: 'x' })).toEqual(DEFAULT_RECORDS)
    storage.setItem(RECORDS_KEY, '[]')
    expect(loadRecords(storage)).toEqual(DEFAULT_RECORDS)
    expect(() => saveRecords(DEFAULT_RECORDS, null)).not.toThrow()
  })

  it('writes the best score and reached wave when the gate falls', () => {
    const storage = new MemoryStorage()
    const game = new Game(5, FIXED_STEP, storage)
    game.start()
    game.wave = 4
    game.world.score = 3700
    game.world.gate.hp = 0
    game.update(1 / 60)

    expect(game.phase).toBe('gameover')
    expect(game.recordRun).toBe(true)
    expect(game.bestScore).toBe(3700)
    expect(game.bestWave).toBe(4)
    expect(loadRecords(storage)).toEqual({ bestScore: 3700, bestWave: 4 })

    // the next boot starts with those records already on the title card
    const next = new Game(5, FIXED_STEP, storage)
    expect(next.bestScore).toBe(3700)
    expect(next.bestWave).toBe(4)
  })

  it('keeps the higher record and only flags a genuine new best', () => {
    const storage = new MemoryStorage()
    saveRecords({ bestScore: 9000, bestWave: 8 }, storage)

    const game = new Game(5, FIXED_STEP, storage)
    game.start()
    game.wave = 3
    game.world.score = 600
    game.world.gate.hp = 0
    game.update(1 / 60)

    expect(game.bestScore).toBe(9000)
    expect(game.bestWave).toBe(8)
    expect(game.recordRun).toBe(false)
    expect(loadRecords(storage)).toEqual({ bestScore: 9000, bestWave: 8 })
  })

  it('remembers the furthest wave when a wave is cleared', () => {
    const storage = new MemoryStorage()
    const game = new Game(5, FIXED_STEP, storage)
    game.start()
    clearWave(game)
    expect(game.phase).toBe('upgrade')

    game.chooseUpgrade(game.offers[0].id)
    expect(game.wave).toBe(2)
    expect(loadRecords(storage).bestWave).toBe(2)
    // the score is only banked when the run ends
    expect(loadRecords(storage).bestScore).toBe(0)
  })
})
