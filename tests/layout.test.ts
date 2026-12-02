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

/** The body of the phone-width media query that holds `marker`. */
function phoneBlock(marker: string): string {
  const open = '@media (max-width: 600px) {'
  let start = css.indexOf(open)
  while (start >= 0) {
    const end = css.indexOf('\n}', start)
    const block = css.slice(start + open.length, end)
    if (block.includes(marker)) return block
    start = css.indexOf(open, start + 1)
  }
  expect.fail(`no phone-width block holding ${marker}`)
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

  it('forces a 48px top inset on phone-width screens', () => {
    // a normal iPhone Safari tab reports env(safe-area-inset-top) as 0px, which
    // used to leave the WAVE · 성문 · KILL bar and the tool rail under the island;
    // the floor is the island height and no more, so the board keeps its height
    expect(phoneBlock('--safe-top')).toContain(
      '--safe-top: max(env(safe-area-inset-top, 0px), 48px)',
    )
  })

  it('fills the whole usable box on phone-width screens — no side pillars', () => {
    // a 9:16 box inside a taller phone screen left black pillars down both sides
    // plus the bezel ring (5u a side), so the board read as framed, not full
    const block = phoneBlock('width: var(--avail-w)')
    expect(block).toContain('width: var(--avail-w)')
    expect(block).toContain('height: var(--avail-h)')
    expect(block).toContain('box-shadow: none')
    // the box is not centred inside #app: stretch leaves no sub-pixel sliver
    expect(block).toContain('place-items: stretch')
  })

  it('keeps the 9:16 arcade cabinet on desktop and tablet', () => {
    // the phone override comes later in the sheet, so the base rule (and its
    // 9:16 box plus stepped bezel) is what every wider surface gets
    const stage = rule('#stage')
    expect(stage).toContain('width: min(var(--avail-w), calc(var(--avail-h) * 9 / 16))')
    expect(stage).toContain('box-shadow:')
    // the base rule comes first and the phone override later, so it wins on phones
    expect(css.indexOf('#stage {')).toBeLessThan(css.indexOf('width: var(--avail-w)'))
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
