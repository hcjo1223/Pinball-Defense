// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const css = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8')

/** The `{ ... }` body of a top-level CSS rule, by selector. */
function rule(selector: string): string {
  const index = css.indexOf(`${selector} {`)
  expect(index, `${selector} rule`).toBeGreaterThanOrEqual(0)
  return css.slice(index, css.indexOf('}', index))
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

  it('keeps the HUD, its rail and the touch surface on the same box', () => {
    // HUD and canvas both inset:0 inside the stage, so shifting the stage by the
    // safe area moves the whole top bar (WAVE · 성문 · KILL · tool rail) with it.
    expect(rule('.hud')).toContain('inset: 0')
    expect(rule('canvas#game')).toContain('inset: 0')
    expect(rule('canvas#game')).toContain('width: 100%')
    expect(rule('canvas#game')).toContain('height: 100%')
  })
})
