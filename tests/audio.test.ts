// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { AudioEngine } from '../src/game/audio'
import { LEGACY_MUTE_KEY } from '../src/game/settings'

beforeEach(() => {
  localStorage.clear()
})

describe('AudioEngine settings', () => {
  it('mutes itself from the settings screen', () => {
    const audio = new AudioEngine()
    expect(audio.muted).toBe(false)

    audio.applySettings({ sfxOn: false, volume: 70 })
    expect(audio.muted).toBe(true)
    expect(localStorage.getItem(LEGACY_MUTE_KEY)).toBe('1')

    audio.applySettings({ sfxOn: true, volume: 70 })
    expect(audio.muted).toBe(false)
    expect(localStorage.getItem(LEGACY_MUTE_KEY)).toBe('0')
  })

  it('accepts the volume range the slider produces without unlocking first', () => {
    const audio = new AudioEngine()
    expect(audio.ready).toBe(false)
    for (const volume of [0, 5, 55, 100]) {
      expect(() => audio.applySettings({ sfxOn: true, volume })).not.toThrow()
    }
    // no AudioContext yet: a preview before the first gesture is simply silent
    expect(() => audio.preview()).not.toThrow()
  })

  it('keeps the ♪ toggle and storage in agreement', () => {
    const audio = new AudioEngine()
    expect(audio.toggleMute()).toBe(true)
    expect(localStorage.getItem(LEGACY_MUTE_KEY)).toBe('1')
    expect(audio.toggleMute()).toBe(false)
    expect(localStorage.getItem(LEGACY_MUTE_KEY)).toBe('0')
  })

  it('starts muted when an older build left the mute key behind', () => {
    localStorage.setItem(LEGACY_MUTE_KEY, '1')
    expect(new AudioEngine().muted).toBe(true)
  })
})
