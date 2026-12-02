// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const css = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8')
const mainTs = readFileSync(resolve(process.cwd(), 'src/main.ts'), 'utf8')
const renderTs = readFileSync(resolve(process.cwd(), 'src/game/render.ts'), 'utf8')

/** The `{ ... }` body of a top-level CSS rule, by selector. */
function rule(selector: string): string {
  const index = css.indexOf(`${selector} {`)
  expect(index, `${selector} rule`).toBeGreaterThanOrEqual(0)
  return css.slice(index, css.indexOf('}', index))
}

/** The body of every block of `marker` whose header contains `header`. */
function block(header: string, marker: string): string {
  let start = css.indexOf(header)
  while (start >= 0) {
    const end = css.indexOf('\n}', start)
    const body = css.slice(start + header.length, end)
    if (body.includes(marker)) return body
    start = css.indexOf(header, start + 1)
  }
  expect.fail(`no block matching ${header} holding ${marker}`)
}

describe('iPhone safe area layout', () => {
  it('opts the page into the safe area', () => {
    expect(html).toContain('viewport-fit=cover')
    expect(html).toContain('apple-mobile-web-app-status-bar-style')
    expect(html).toContain('black-translucent')
  })

  it('reads the notch, home indicator and side insets from the browser', () => {
    for (const side of ['top', 'bottom', 'left', 'right']) {
      expect(css).toContain(`--safe-${side}: env(safe-area-inset-${side}, 0px)`)
    }
    expect(css).toContain('--avail-w: calc(100vw - var(--safe-left) - var(--safe-right))')
    expect(css).toContain('--avail-h: calc(var(--vh) - var(--safe-top) - var(--safe-bottom))')
  })

  it('pads the app by the safe area and sizes the stage inside it', () => {
    const app = rule('#app')
    expect(app).toContain(
      'padding: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left)',
    )
    expect(app).toContain('height: var(--vh)')

    const stage = rule('#stage')
    expect(stage).toContain('width: min(var(--avail-w), calc(var(--avail-h) * 9 / 16))')
    expect(stage).toContain('height: min(var(--avail-h), calc(var(--avail-w) * 16 / 9))')
    // no bare viewport units left that would slide the board under the status bar
    expect(stage).not.toContain('100vw')
    expect(stage).not.toContain('100dvh')
  })

  it('keeps the 9:16 board ratio and a full-height usable viewport behind it', () => {
    expect(css).toContain('@supports (height: 100dvh)')
    expect(css).toContain('--vh: 100dvh')
    expect(rule('#stage')).toContain('* 9 / 16')
    expect(rule('#stage')).toContain('* 16 / 9')
  })

  it('forces a 48px top inset on iPhone Safari only', () => {
    // Safari tab (or home-screen app) paints under the status bar and reports
    // env() = 0, so the floor is what keeps the WAVE · 성문 · KILL bar below the
    // island; the floor is the island height and no more.
    expect(block('@media (max-width: 600px) {', 'html.ios-safari')).toContain(
      '--safe-top: max(env(safe-area-inset-top, 0px), 48px)',
    )
    expect(css).toContain('html.ios-safari {')
    // main.ts is what tags the page, and only for Safari on iOS
    expect(mainTs).toContain("classList.add('ios-safari')")
    expect(mainTs).toContain('CriOS|FxiOS|EdgiOS|OPiOS|GSA')
  })

  it('gives Chrome, Edge and Firefox on iOS no forced top band', () => {
    // those browsers put their address bar outside the web view: a 48px floor
    // there is a wasted black band and a shorter, squashed board
    const phoneBlocks = css.split('@media (max-width: 600px)').slice(1)
    for (const body of phoneBlocks) {
      const head = body.slice(0, body.indexOf('\n}'))
      if (head.includes('--safe-top')) {
        expect(head, 'only html.ios-safari may raise --safe-top').toContain('html.ios-safari')
        expect(head).not.toContain(':root')
      }
    }
  })

  it('fills the phone width without a viewport unit — no side pillars, no overflow', () => {
    // a 9:16 box inside a taller phone screen left black pillars down both sides
    // plus the bezel ring; `100vw` then made the box wider than the glass on
    // Safari and cut the KILL chip and the plunger lane off the right edge
    const stage = block('@media (max-width: 600px) {', 'aspect-ratio: 9 / 16')
    expect(stage).toContain('width: min(100%, calc(var(--avail-h) * 9 / 16 * 1.05))')
    expect(stage).toContain('max-width: 100%')
    expect(stage).toContain('min-width: 0')
    expect(stage).toContain('max-height: 100%')
    expect(stage).toContain('aspect-ratio: 9 / 16')
    expect(stage).toContain('box-shadow: none')
    expect(stage).not.toContain('100vw')
    expect(stage).not.toContain('var(--avail-w)')
  })

  it('never lets a short box squash the board more than 5%', () => {
    // a Safari tab with its toolbar up leaves ~600px of height under a 393px
    // width: filling it would stretch every round bumper into an ellipse, so the
    // box stops at 5% off 9:16 and gives the rest back as narrow side bands
    const stage = block('@media (max-width: 600px) {', 'aspect-ratio: 9 / 16')
    expect(stage).toContain('* 1.05')
  })

  it('pins the app to the viewport so nothing can scroll it sideways', () => {
    const app = rule('#app')
    expect(app).toContain('position: fixed')
    expect(app).toContain('inset: 0')
    expect(app).toContain('max-width: 100%')
    expect(app).toContain('overflow: hidden')
    const page = rule('html,\nbody')
    expect(page).toContain('width: 100%')
    expect(page).toContain('max-width: 100%')
    expect(page).toContain('overflow: hidden')
  })

  it('never sizes the canvas from JavaScript', () => {
    // an inline px box outlives the layout that produced it: after Safari
    // settles a toolbar the canvas keeps drawing at the old, larger size and the
    // board's right edge slides off the glass. CSS owns the display size.
    expect(renderTs).not.toContain('canvas.style.width')
    expect(renderTs).not.toContain('canvas.style.height')
    expect(renderTs).not.toContain('style.width =')
    expect(rule('canvas#game')).toContain('width: 100%')
    expect(rule('canvas#game')).toContain('height: 100%')
  })

  it('re-measures the box after Safari settles its toolbars', () => {
    expect(mainTs).toContain('visualViewport')
    expect(mainTs).toContain("addEventListener('pageshow'")
    expect(mainTs).toContain('ResizeObserver')
    // and never scales the HUD past what is on the glass
    expect(mainTs).toContain('Math.min(rect.width, window.innerWidth')
    // a stray double tap or pinch must not zoom the board out of place
    expect(mainTs).toContain("'gesturestart'")
  })

  it('keeps the 9:16 arcade cabinet on desktop and tablet', () => {
    // the phone override comes later in the sheet, so the base rule (and its
    // 9:16 box plus stepped bezel) is what every wider surface gets
    const stage = rule('#stage')
    expect(stage).toContain('width: min(var(--avail-w), calc(var(--avail-h) * 9 / 16))')
    expect(stage).toContain('box-shadow:')
    // the base rule comes first and the phone override later, so it wins on phones
    expect(css.indexOf('#stage {')).toBeLessThan(css.indexOf('aspect-ratio: 9 / 16'))
  })

  it('pads the stage top by the forced inset and carries the HUD with it', () => {
    expect(rule('#app')).toContain('padding: var(--safe-top)')
    // the floor lives in --safe-top, so #app, --avail-h and the stage all move
    expect(rule('#stage')).toContain('var(--avail-h)')
    // both HUD rows hang off the stage's top edge, so the padding carries them down
    expect(rule('.hud-top')).toContain('top: calc(var(--u) * 10)')
    expect(rule('.hud-top')).toContain('left: calc(var(--u) * 10)')
    expect(rule('.hud-tools')).toContain('top: calc(var(--u) * 55)')
  })

  it('keeps the HUD, its rail and the touch surface on the same box', () => {
    // HUD and canvas both inset:0 inside the stage, so shifting the stage by the
    // safe area moves the whole top bar (WAVE · 성문 · KILL · tool rail) with it.
    expect(rule('.hud')).toContain('inset: 0')
    expect(rule('canvas#game')).toContain('inset: 0')
    expect(rule('canvas#game')).toContain('width: 100%')
    expect(rule('canvas#game')).toContain('height: 100%')
  })
})
