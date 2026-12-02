/**
 * Player options and personal bests, kept in one small `localStorage` record.
 *
 * The settings screen, the top HUD's ♪ button and the renderer/audio engines
 * all read from the same store, so a value can never disagree with what is
 * actually happenning on the table: switching screen shake off in the pause
 * menu takes effect on the next frame, and muting with `M` shows up as OFF in
 * the settings panel.
 *
 * Every read is defensive: private browsing, a disabled storage or a value
 * written by an older build must never stop the game from booting, so a bad
 * record is dropped and the defaults are used instead.
 */

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface GameSettings {
  /** Effects master switch (the ♪ button and the `M` key). */
  sfxOn: boolean
  /** Effects volume, 0..100, applied to the audio engine's master gain. */
  volume: number
  /** Screen shake on impacts, boss kills and gate hits. */
  shake: boolean
  /** Floating damage / combo / repair numbers over the table. */
  popups: boolean
}

export interface Records {
  bestScore: number
  bestWave: number
}

export const SETTINGS_KEY = 'ballwark.settings.v1'
export const RECORDS_KEY = 'ballwark.records.v1'
/** Written by builds before the settings screen existed; migrated on load. */
export const LEGACY_MUTE_KEY = 'ballwark.muted'

export const DEFAULT_SETTINGS: GameSettings = {
  sfxOn: true,
  volume: 80,
  shake: true,
  popups: true,
}

export const DEFAULT_RECORDS: Records = { bestScore: 0, bestWave: 0 }

/**
 * The real `localStorage` when the browser allows it, otherwise null. The
 * probe write is what catches Safari's "block all cookies" mode, where merely
 * touching `localStorage.setItem` throws.
 */
export function resolveStorage(): StorageLike | null {
  try {
    const store = (globalThis as { localStorage?: StorageLike }).localStorage
    if (!store) return null
    const probe = '__ballwark_probe__'
    store.setItem(probe, '1')
    store.removeItem(probe)
    return store
  } catch {
    return null
  }
}

export function clampVolume(value: unknown, fallback = DEFAULT_SETTINGS.volume): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(100, Math.max(0, Math.round(value)))
}

function asFlag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Coerces whatever was in storage into a complete, in-range settings object. */
export function normalizeSettings(raw: unknown): GameSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    sfxOn: asFlag(src.sfxOn, DEFAULT_SETTINGS.sfxOn),
    volume: clampVolume(src.volume),
    shake: asFlag(src.shake, DEFAULT_SETTINGS.shake),
    popups: asFlag(src.popups, DEFAULT_SETTINGS.popups),
  }
}

export function loadSettings(storage: StorageLike | null = resolveStorage()): GameSettings {
  if (!storage) return { ...DEFAULT_SETTINGS }
  try {
    const raw = storage.getItem(SETTINGS_KEY)
    if (raw === null) {
      // First boot after this build: honour the old ♪ toggle once, so a player
      // who had muted the table is not startled by sound on the next launch.
      const legacyMuted = storage.getItem(LEGACY_MUTE_KEY) === '1'
      return { ...DEFAULT_SETTINGS, sfxOn: !legacyMuted }
    }
    return normalizeSettings(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: GameSettings, storage: StorageLike | null = resolveStorage()): void {
  if (!storage) return
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    // Keep the old key in step: an older build opened later still respects it.
    storage.setItem(LEGACY_MUTE_KEY, settings.sfxOn ? '0' : '1')
  } catch {
    /* the settings simply will not survive this session */
  }
}

export function normalizeRecords(raw: unknown): Records {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const bestScore = typeof src.bestScore === 'number' && Number.isFinite(src.bestScore) ? Math.max(0, Math.floor(src.bestScore)) : 0
  const bestWave = typeof src.bestWave === 'number' && Number.isFinite(src.bestWave) ? Math.max(0, Math.floor(src.bestWave)) : 0
  return { bestScore, bestWave }
}

export function loadRecords(storage: StorageLike | null = resolveStorage()): Records {
  if (!storage) return { ...DEFAULT_RECORDS }
  try {
    const raw = storage.getItem(RECORDS_KEY)
    if (!raw) return { ...DEFAULT_RECORDS }
    return normalizeRecords(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_RECORDS }
  }
}

export function saveRecords(records: Records, storage: StorageLike | null = resolveStorage()): void {
  if (!storage) return
  try {
    storage.setItem(RECORDS_KEY, JSON.stringify(normalizeRecords(records)))
  } catch {
    /* personal bests are nice to keep, never required to play */
  }
}

/**
 * One live settings object shared by the UI, the audio engine and the
 * renderer. `patch` writes storage once and tells every listener the complete
 * new values, so listeners never have to merge partials themselves.
 */
export class SettingsStore {
  private current: GameSettings
  private listeners = new Set<(next: GameSettings) => void>()

  constructor(private storage: StorageLike | null = resolveStorage()) {
    this.current = loadSettings(storage)
  }

  get values(): GameSettings {
    return this.current
  }

  patch(partial: Partial<GameSettings>): GameSettings {
    this.current = normalizeSettings({ ...this.current, ...partial })
    saveSettings(this.current, this.storage)
    for (const listener of this.listeners) listener(this.current)
    return this.current
  }

  reset(): GameSettings {
    return this.patch(DEFAULT_SETTINGS)
  }

  subscribe(listener: (next: GameSettings) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}
