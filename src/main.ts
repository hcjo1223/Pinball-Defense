import './style.css'
import { AudioEngine } from './game/audio'
import { Game } from './game/game'
import { Renderer } from './game/render'
import { SettingsStore, type GameSettings } from './game/settings'
import { UI } from './game/ui'
import type { GameEvent } from './game/world'

const stage = document.getElementById('stage')
const canvas = document.getElementById('game') as HTMLCanvasElement | null
if (!stage || !canvas) throw new Error('Stage markup is missing')

const game = new Game()
const renderer = new Renderer(canvas)
const audio = new AudioEngine()
const settings = new SettingsStore()

/** Pushes the stored options into every engine that reads them. */
function applySettings(next: GameSettings): void {
  audio.applySettings(next)
  renderer.applySettings(next)
  ui.setMuted(!next.sfxOn)
}

// Debug hook: lets the screenshot/QA tooling stage a deterministic scene.
;(window as unknown as { ballwark?: { game: Game; settings: SettingsStore } }).ballwark = {
  game,
  settings,
}

const ui = new UI(
  {
    onStart: () => {
      audio.unlock()
      game.start()
      ui.toast('웨이브 1 시작!', 1000)
    },
    onPick: (id) => {
      const card = game.chooseUpgrade(id)
      if (card) ui.toast(`${card.icon} ${card.title}`, 1100)
    },
    onResume: () => game.resume(),
    onRestart: () => {
      game.restart()
      ui.toast('새 판 시작!', 1000)
    },
    onTogglePause: () => game.togglePause(),
    onToggleMute: () => {
      audio.unlock()
      applySettings(settings.patch({ sfxOn: !settings.values.sfxOn }))
    },
    onNudge: () => {
      audio.unlock()
      game.nudge(0)
    },
    onSettingsChange: (next) => applySettings(next),
    onTestSound: () => {
      audio.unlock()
      audio.preview()
    },
  },
  settings,
)
applySettings(settings.values)

// --------------------------------------------------------------------- layout

/**
 * Which iOS browser is this? Only Safari paints the page under the status bar:
 * in a normal tab (and in a home-screen app) the top of the document is behind
 * the Dynamic Island, and Safari sometimes reports `env(safe-area-inset-top)`
 * as 0px there, so style.css keeps a 48px floor for `html.ios-safari`.
 * Chrome (CriOS), Edge, Firefox, Opera and the Google app put their own address
 * bar outside the web view and hand the page a box that already starts below
 * the status bar, so that floor is only a wasted black band and a shorter,
 * squashed board on those browsers.
 */
function markBrowser(): void {
  const ua = navigator.userAgent
  const isIOS =
    /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1)
  const isSiblingBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)
  if (isIOS && !isSiblingBrowser) document.documentElement.classList.add('ios-safari')
}
markBrowser()

/**
 * The stage box is the only source of truth for the HUD scale and the canvas
 * backing store. Both are clamped to the glass: if the layout ever hands back a
 * box wider than what the player can see (Safari settling a toolbar, or the page
 * left pinched from an earlier tap), sizing to it pushes the KILL chip and the
 * right plunger lane off the right edge.
 */
function fit(): void {
  const rect = stage!.getBoundingClientRect()
  if (rect.width < 1) return
  const visibleW = Math.min(rect.width, window.innerWidth || rect.width)
  stage!.style.setProperty('--u', `${visibleW / 450}px`)
  renderer.resize(visibleW, window.devicePixelRatio || 1)
}

fit()
window.addEventListener('resize', fit)
window.addEventListener('orientationchange', () => window.setTimeout(fit, 120))
window.addEventListener('pageshow', fit)
// iOS Safari reports the usable box through visualViewport; the toolbars slide
// away without a window resize, and the stage has to re-measure so the HUD and
// the flipper thumbs stay inside the safe area.
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', fit)
  window.visualViewport.addEventListener('scroll', fit)
}
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => fit()).observe(stage)
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) fit()
})
// Safari reports its final safe area and toolbar height a few frames after the
// first paint. Re-measure on the way, so the board can never be left at the
// size of a viewport that no longer exists.
for (const delay of [0, 60, 250, 800, 1600]) window.setTimeout(fit, delay)

// The board is the whole screen and is played by tapping: a stray double tap or
// pinch must not zoom the page, which would shift the board and put the flippers
// under the toolbar.
for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
  document.addEventListener(type, (event) => event.preventDefault(), { passive: false })
}

// ---------------------------------------------------------------------- input

const held: Record<'left' | 'right', boolean> = { left: false, right: false }

function setFlipper(side: 'left' | 'right', pressed: boolean): void {
  if (held[side] === pressed) return
  held[side] = pressed
  game.setFlipper(side, pressed)
}

function releaseAll(): void {
  setFlipper('left', false)
  setFlipper('right', false)
  pointers.clear()
}

const LEFT_KEYS = new Set(['KeyA', 'KeyZ', 'ArrowLeft'])
const RIGHT_KEYS = new Set(['KeyD', 'Slash', 'ArrowRight'])
const NUDGE_KEYS = new Set(['Space', 'ShiftLeft', 'ShiftRight'])

window.addEventListener('keydown', (e) => {
  if (e.repeat) {
    if (LEFT_KEYS.has(e.code) || RIGHT_KEYS.has(e.code) || NUDGE_KEYS.has(e.code)) {
      e.preventDefault()
    }
    return
  }
  if (LEFT_KEYS.has(e.code)) {
    e.preventDefault()
    audio.unlock()
    setFlipper('left', true)
  } else if (RIGHT_KEYS.has(e.code)) {
    e.preventDefault()
    audio.unlock()
    setFlipper('right', true)
  } else if (NUDGE_KEYS.has(e.code)) {
    e.preventDefault()
    audio.unlock()
    game.nudge(0)
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault()
    // A settings/guide panel swallows the first press: close it, stay paused.
    if (ui.closePanel()) return
    if (game.phase === 'playing' || game.phase === 'paused') game.togglePause()
  } else if (e.code === 'KeyM') {
    applySettings(settings.patch({ sfxOn: !settings.values.sfxOn }))
  } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (ui.panelOpen) return
    if (game.phase === 'title' || game.phase === 'gameover') {
      audio.unlock()
      game.start()
    }
  }
})

window.addEventListener('keyup', (e) => {
  if (LEFT_KEYS.has(e.code)) setFlipper('left', false)
  else if (RIGHT_KEYS.has(e.code)) setFlipper('right', false)
})

const pointers = new Map<number, 'left' | 'right'>()

function sideFor(clientX: number): 'left' | 'right' {
  const rect = canvas!.getBoundingClientRect()
  return clientX - rect.left < rect.width / 2 ? 'left' : 'right'
}

canvas.addEventListener('pointerdown', (e) => {
  if (game.phase !== 'playing') return
  e.preventDefault()
  audio.unlock()
  const side = sideFor(e.clientX)
  pointers.set(e.pointerId, side)
  setFlipper(side, true)
})

function endPointer(e: PointerEvent): void {
  const side = pointers.get(e.pointerId)
  if (!side) return
  pointers.delete(e.pointerId)
  if (![...pointers.values()].includes(side)) setFlipper(side, false)
}

canvas.addEventListener('pointerup', endPointer)
canvas.addEventListener('pointercancel', endPointer)
canvas.addEventListener('pointerleave', endPointer)
window.addEventListener('blur', releaseAll)

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    releaseAll()
    game.pause()
  }
})

// ----------------------------------------------------------------------- loop

function handleEvents(events: GameEvent[]): void {
  for (const event of events) {
    audio.play(event)
    switch (event.type) {
      case 'waveClear':
        ui.toast(`웨이브 ${event.value} 클리어!`, 1200)
        break
      case 'bossRepair':
        ui.toast(`보스 격파! 성문 +${event.value} 회복`, 1400)
        break
      case 'waveStart':
        if ((event.value ?? 0) > 1) ui.toast(`웨이브 ${event.value}`, 900)
        break
      case 'boss':
        ui.toast('⚠ BOSS 등장', 1400)
        break
      case 'gameOver':
        releaseAll()
        break
      default:
        break
    }
  }
}

let last = performance.now()

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now

  if (game.phase === 'title') renderer.drawIdleDemo(game.world, now)
  game.update(dt)
  handleEvents(game.drainEvents())
  renderer.draw(game, now)
  ui.sync(game)
  requestAnimationFrame(frame)
}

ui.sync(game)
requestAnimationFrame(frame)
