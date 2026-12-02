// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Game } from '../src/game/game'
import { UI, type UIHandlers } from '../src/game/ui'

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))

function mountMarkup(): void {
  document.body.innerHTML = body.replace(/<script[\s\S]*?<\/script>/g, '')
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
  }
}

/** Empties the field and runs out the one-second victory beat. */
function clearWave(game: Game): void {
  game.world.spawnQueue = []
  game.world.monsters = []
  game.update(1 / 60)
  for (let t = 0; t < 1.05; t += 1 / 60) game.update(1 / 60)
}

beforeEach(() => {
  mountMarkup()
})

describe('UI', () => {
  it('shows the title screen with a start button', () => {
    const handlers = makeHandlers()
    const ui = new UI(handlers)
    const game = new Game(5)
    ui.sync(game)

    const overlay = document.getElementById('overlay')!
    expect(overlay.classList.contains('is-on')).toBe(true)
    expect(overlay.textContent).toContain('BALLWARK')
    expect(document.getElementById('hud')!.classList.contains('is-hidden')).toBe(true)

    const start = overlay.querySelector<HTMLButtonElement>('[data-action="start"]')!
    start.click()
    expect(handlers.onStart).toHaveBeenCalledTimes(1)
  })

  it('hides the overlay and fills the HUD during play', () => {
    const ui = new UI(makeHandlers())
    const game = new Game(5)
    game.start()
    ui.sync(game)

    const overlay = document.getElementById('overlay')!
    expect(overlay.classList.contains('is-on')).toBe(false)
    expect(document.getElementById('hud')!.classList.contains('is-hidden')).toBe(false)
    expect(document.getElementById('hud-wave')!.textContent).toBe('1')
    expect(document.getElementById('hud-gate-text')!.textContent).toBe('100 / 100')
    expect(parseFloat(document.getElementById('hud-gate-fill')!.style.width)).toBe(100)
    expect(document.getElementById('hud-balls')!.textContent).toBe('●')
  })

  it('offers three upgrade cards and reports the pick', () => {
    const handlers = makeHandlers()
    const ui = new UI(handlers)
    const game = new Game(5)
    game.start()
    clearWave(game)
    ui.sync(game)

    const cards = document.querySelectorAll<HTMLButtonElement>('.card')
    expect(cards.length).toBe(3)
    expect(document.getElementById('overlay')!.textContent).toContain('업그레이드')

    const id = cards[0].dataset.id!
    cards[0].click()
    expect(handlers.onPick).toHaveBeenCalledWith(id)
  })

  it('shows the run summary when the gate falls', () => {
    const ui = new UI(makeHandlers())
    const game = new Game(5)
    game.start()
    game.world.score = 1234
    game.world.gate.hp = 0
    game.update(1 / 60)
    ui.sync(game)

    const overlay = document.getElementById('overlay')!
    expect(overlay.classList.contains('is-on')).toBe(true)
    expect(overlay.textContent).toContain('성문이 함락되었다')
    expect(overlay.textContent).toContain('1,234')
  })

  it('reflects mute and pause controls', () => {
    const handlers = makeHandlers()
    const ui = new UI(handlers)
    ui.setMuted(true)
    const mute = document.getElementById('btn-mute')!
    expect(mute.classList.contains('is-off')).toBe(true)
    expect(mute.getAttribute('aria-pressed')).toBe('true')
    ui.setMuted(false)
    expect(mute.classList.contains('is-off')).toBe(false)
    mute.click()
    expect(handlers.onToggleMute).toHaveBeenCalled()
    document.getElementById('btn-pause')!.click()
    expect(handlers.onTogglePause).toHaveBeenCalled()
  })

  it('keeps mute, pause and nudge in the top tool rail, clear of the flippers', () => {
    const rail = document.getElementById('hud-tools')!
    for (const id of ['btn-mute', 'btn-pause', 'btn-nudge']) {
      expect(rail.contains(document.getElementById(id)), `${id} in the rail`).toBe(true)
    }
    // the old bottom-left button row is gone: the board bottom is thumb-only
    expect(document.querySelector('.hud-btns')).toBeNull()
  })

  it('lists owned synergies and gate state', () => {
    const ui = new UI(makeHandlers())
    const game = new Game(5)
    game.start()
    game.state.stacks.chain_ball = 2
    game.world.gate.hp = 18
    ui.sync(game)

    expect(document.getElementById('hud-synergy')!.textContent).toContain('연쇄 번개')
    expect(document.getElementById('hud-synergy')!.textContent).toContain('×2')
    expect(parseFloat(document.getElementById('hud-gate-fill')!.style.width)).toBe(18)
    expect(document.querySelector('.gate')!.classList.contains('is-critical')).toBe(true)
  })

  it('adds a machine to the draft once it is standing on the field', () => {
    const ui = new UI(makeHandlers())
    const game = new Game(5)
    game.start()
    game.world.installMachine('coil')
    clearWave(game)
    ui.sync(game)

    const ids = [...document.querySelectorAll<HTMLButtonElement>('.card')].map((c) => c.dataset.id)
    const offers = game.offers.map((card) => card.id)
    expect(new Set(ids)).toEqual(new Set(offers))
    for (const card of game.offers) {
      if (card.id === 'upgrade_coil') expect(card.title).toBe('고전압 코일')
    }
  })

  it('reports machine levels beside the upgrade tags', () => {
    const ui = new UI(makeHandlers())
    const game = new Game(5)
    game.start()
    game.world.upgradeMachine('bumper')
    game.state.stacks.chain_ball = 1
    ui.sync(game)

    const synergy = document.getElementById('hud-synergy')!
    expect(synergy.textContent).toContain('범퍼 Lv.2')
    expect(synergy.textContent).toContain('연쇄 번개')
    expect(synergy.querySelector('.tag-machine')).not.toBeNull()
    expect(synergy.querySelector('.tag-machine.is-max')).toBeNull()

    for (let i = 0; i < 3; i++) game.world.upgradeMachine('bumper')
    ui.sync(game)
    expect(synergy.textContent).toContain('범퍼 Lv.3')
    expect(synergy.querySelector('.tag-machine.is-max')).not.toBeNull()
  })

  it('shows the pause screen', () => {
    const handlers = makeHandlers()
    const ui = new UI(handlers)
    const game = new Game(5)
    game.start()
    game.pause()
    ui.sync(game)
    const overlay = document.getElementById('overlay')!
    expect(overlay.classList.contains('is-on')).toBe(true)
    expect(overlay.textContent).toContain('일시정지')
    overlay.querySelector<HTMLButtonElement>('[data-action="resume"]')!.click()
    expect(handlers.onResume).toHaveBeenCalled()
  })
})
