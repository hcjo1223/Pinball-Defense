// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Game, FIXED_STEP } from '../src/game/game'
import { SettingsStore, saveRecords, type StorageLike } from '../src/game/settings'
import { UI, type UIHandlers } from '../src/game/ui'

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))

function mountMarkup(): void {
  document.body.innerHTML = body.replace(/<script[\s\S]*?<\/script>/g, '')
}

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

function makeHandlers(): UIHandlers {
  return {
    onStart: vi.fn(),
    onPick: vi.fn(),
    onResume: vi.fn(),
    onRestart: vi.fn(),
    onTogglePause: vi.fn(),
    onToggleMute: vi.fn(),
    onNudge: vi.fn(),
    onSettingsChange: vi.fn(),
    onTestSound: vi.fn(),
  }
}

function overlay(): HTMLElement {
  return document.getElementById('overlay')!
}

function click(action: string): void {
  const node = overlay().querySelector<HTMLElement>(`[data-action="${action}"]`)
  if (!node) throw new Error(`no [data-action="${action}"] on the overlay`)
  node.click()
}

let memory: MemoryStorage

beforeEach(() => {
  mountMarkup()
  memory = new MemoryStorage()
})

function makeUI(handlers: UIHandlers = makeHandlers(), storage: MemoryStorage = memory) {
  return { ui: new UI(handlers, new SettingsStore(storage)), handlers }
}

describe('title screen', () => {
  it('shows the personal bests from storage', () => {
    saveRecords({ bestScore: 12345, bestWave: 7 }, memory)
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)

    expect(overlay().textContent).toContain('BALLWARK')
    expect(overlay().textContent).toContain('12,345')
    expect(overlay().textContent).toContain('WAVE 7')
    expect(overlay().querySelector('.record-card')).not.toBeNull()
  })

  it('invites the first run when nothing is recorded yet', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)

    expect(overlay().textContent).toContain('아직 기록이 없습니다')
    expect(overlay().querySelector('.record-card')).not.toBeNull()
  })

  it('starts the run from the arcade start button', () => {
    const { ui, handlers } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)

    click('start')
    expect(handlers.onStart).toHaveBeenCalledTimes(1)
  })

  it('offers the settings and guide buttons beside the start button', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)

    expect(overlay().querySelector('[data-action="settings"]')).not.toBeNull()
    expect(overlay().querySelector('[data-action="guide"]')).not.toBeNull()
    expect(overlay().querySelector('.btn-start')).not.toBeNull()
  })
})

describe('settings screen', () => {
  it('opens from the title and flips the effect switch through the store', () => {
    const handlers = makeHandlers()
    const store = new SettingsStore(memory)
    const ui = new UI(handlers, store)
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)

    click('settings')
    ui.sync(game)
    expect(overlay().textContent).toContain('설정')
    expect(overlay().textContent).toContain('효과음 볼륨')

    const toggle = overlay().querySelector<HTMLElement>('[data-action="toggle-sfx"]')!
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    toggle.click()

    expect(store.values.sfxOn).toBe(false)
    expect(handlers.onSettingsChange).toHaveBeenCalled()
    expect(JSON.parse(memory.getItem('ballwark.settings.v1')!).sfxOn).toBe(false)

    ui.sync(game)
    expect(overlay().querySelector('[data-action="toggle-sfx"]')!.getAttribute('aria-checked')).toBe('false')
  })

  it('moves the volume slider without re-rendering it under the thumb', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)
    click('settings')
    ui.sync(game)

    const range = document.getElementById('set-volume') as HTMLInputElement
    range.value = '35'
    range.dispatchEvent(new Event('input', { bubbles: true }))
    expect(document.getElementById('set-volume-val')!.textContent).toBe('35%')
    expect(JSON.parse(memory.getItem('ballwark.settings.v1')!).volume).toBe(35)

    // a repaint on the next frame keeps the very same slider node, so a drag
    // that is still under the finger is not cancelled half way
    ui.sync(game)
    expect(document.getElementById('set-volume')).toBe(range)
  })

  it('plays the test chime from the button and on slider release', () => {
    const { ui, handlers } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)
    click('settings')
    ui.sync(game)

    click('test-sound')
    expect(handlers.onTestSound).toHaveBeenCalledTimes(1)

    const range = document.getElementById('set-volume') as HTMLInputElement
    range.dispatchEvent(new Event('change', { bubbles: true }))
    expect(handlers.onTestSound).toHaveBeenCalledTimes(2)
  })

  it('restores every option with the reset button', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)
    click('settings')
    ui.sync(game)

    click('toggle-shake')
    ui.sync(game)
    click('toggle-popups')
    ui.sync(game)
    const range = document.getElementById('set-volume') as HTMLInputElement
    range.value = '10'
    range.dispatchEvent(new Event('input', { bubbles: true }))
    expect(overlay().textContent).toContain('10%')

    click('reset-settings')
    ui.sync(game)
    expect(JSON.parse(memory.getItem('ballwark.settings.v1')!)).toEqual({
      sfxOn: true,
      volume: 80,
      shake: true,
      popups: true,
    })
    expect(document.getElementById('set-volume-val')!.textContent).toBe('80%')
  })

  it('opens from the pause screen and returns to it when closed', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    game.start()
    game.pause()
    ui.sync(game)
    expect(overlay().textContent).toContain('일시정지')

    click('settings')
    ui.sync(game)
    expect(overlay().textContent).toContain('효과음')

    click('close-panel')
    ui.sync(game)
    expect(overlay().textContent).toContain('일시정지')
    expect(game.phase).toBe('paused')
  })

  it('repaints when the mute is changed from the HUD while the panel is open', () => {
    const store = new SettingsStore(memory)
    const ui = new UI(makeHandlers(), store)
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)
    click('settings')
    ui.sync(game)

    // as if the ♪ button or the M key had switched the effects off
    store.patch({ sfxOn: false })
    ui.sync(game)
    expect(overlay().querySelector('[data-action="toggle-sfx"]')!.getAttribute('aria-checked')).toBe('false')
  })

  it('reports whether a panel was open, for the Escape key', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)
    expect(ui.panelOpen).toBe(false)
    expect(ui.closePanel()).toBe(false)

    click('guide')
    ui.sync(game)
    expect(ui.panelOpen).toBe(true)
    expect(ui.closePanel()).toBe(true)
  })
})

describe('guide screen', () => {
  it('summarises the controls, the enemies and the gimmicks', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    ui.sync(game)

    click('guide')
    ui.sync(game)
    const text = overlay().textContent!
    expect(text).toContain('조작법')
    expect(text).toContain('언데드 기사')
    expect(text).toContain('브루트 킹')
    expect(text).toContain('드레인 무피해')
    expect(overlay().querySelectorAll('.guide-list li').length).toBe(7)
  })
})

describe('pause screen', () => {
  it('summarises the wave, score, gate and loadout', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    game.start()
    game.wave = 3
    game.world.score = 4200
    game.world.gate.hp = 64
    game.state.stacks.chain_ball = 2
    ui.sync(game)
    game.pause()
    ui.sync(game)

    const text = overlay().textContent!
    expect(text).toContain('일시정지')
    expect(text).toContain('4,200')
    expect(text).toContain('64')
    expect(text).toContain('연쇄 번개')
    expect(overlay().querySelector('[data-action="resume"]')).not.toBeNull()
    expect(overlay().querySelector('[data-action="restart"]')).not.toBeNull()
    expect(overlay().querySelector('[data-action="settings"]')).not.toBeNull()

    click('resume')
    expect(ui.panelOpen).toBe(false)
  })

  it('lists installed machine levels beside the synergies', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    game.start()
    game.world.installMachine('coil')
    game.world.upgradeMachine('coil')
    game.pause()
    ui.sync(game)

    expect(overlay().textContent).toContain('번개 코일 Lv.2')
  })
})

describe('game over screen', () => {
  it('marks a new personal best', () => {
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    game.start()
    game.world.score = 500
    game.world.gate.hp = 0
    game.update(1 / 60)
    ui.sync(game)

    expect(overlay().textContent).toContain('성문이 함락되었다')
    expect(overlay().textContent).toContain('NEW RECORD')
  })

  it('shows the standing record when the run did not beat it', () => {
    saveRecords({ bestScore: 9000, bestWave: 8 }, memory)
    const { ui } = makeUI()
    const game = new Game(5, FIXED_STEP, memory)
    game.start()
    game.world.score = 500
    game.world.gate.hp = 0
    game.update(1 / 60)
    ui.sync(game)

    expect(overlay().textContent).toContain('BEST')
    expect(overlay().textContent).not.toContain('NEW RECORD')
    expect(overlay().textContent).toContain('9,000')
  })
})
