// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { Game } from '../src/game/game'
import { Renderer } from '../src/game/render'

/** Records drawing calls and stands in for gradients so the renderer can run headlessly. */
function makeFakeContext(): CanvasRenderingContext2D {
  const calls: string[] = []
  const gradient = { addColorStop: () => undefined }
  const target: Record<string, unknown> = { __calls: calls }
  return new Proxy(target, {
    get(obj, prop: string) {
      if (prop === 'canvas') return { width: 900, height: 1600 }
      if (prop === '__calls') return calls
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => gradient
      }
      if (prop === 'measureText') return () => ({ width: 20 })
      if (prop in obj) return obj[prop]
      const fn = (...args: unknown[]) => {
        calls.push(`${prop}(${args.length})`)
      }
      obj[prop] = fn
      return fn
    },
    set(obj, prop: string, value) {
      obj[prop] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
}

const contexts: CanvasRenderingContext2D[] = []

beforeEach(() => {
  contexts.length = 0
  HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement) {
    const ctx = makeFakeContext()
    contexts.push(ctx)
    return ctx as unknown as RenderingContext
  } as HTMLCanvasElement['getContext']
})

function drawOnce(game: Game, now = 1000): void {
  const canvas = document.createElement('canvas')
  const renderer = new Renderer(canvas)
  renderer.resize(450, 2)
  renderer.draw(game, now)
}

describe('Renderer', () => {
  it('draws the title board', () => {
    const game = new Game(1)
    expect(() => drawOnce(game)).not.toThrow()
    const calls = (contexts[contexts.length - 1] as unknown as { __calls: string[] }).__calls
    expect(calls.length).toBeGreaterThan(50)
  })

  it('draws monsters, balls, machines and effects', () => {
    const game = new Game(11)
    game.start()
    game.world.spawnQueue = []
    for (let i = 0; i < 12; i++) game.world.step(1 / 120)
    game.world.launchBall()
    game.world.burst(200, 500, '#fff', 20, 200)
    game.world.arcs.push({ x1: 100, y1: 100, x2: 300, y2: 300, life: 0.2, maxLife: 0.2, color: '#fff' })
    game.world.popups.push({ x: 200, y: 300, vy: -40, text: '12', color: '#fff', size: 12, life: 1, maxLife: 1 })
    game.world.installMachine('coil')
    game.world.installMachine('furnace')
    game.world.installMachine('accelerator')

    expect(() => drawOnce(game, 5000)).not.toThrow()
  })

  it('draws the victory-beat banner while the wave is clearing', () => {
    const game = new Game(2)
    game.start()
    game.world.spawnQueue = []
    game.world.monsters = []
    game.update(1 / 60)
    expect(game.phase).toBe('playing')
    expect(game.clearDelay).toBeGreaterThan(0)
    expect(() => drawOnce(game, 3000)).not.toThrow()
  })

  it('draws the boss-clear banner with the gate repair line', () => {
    const game = new Game(5)
    game.start()
    game.wave = 5
    game.world.wave = 5
    game.world.gate.hp = 50
    game.world.spawnQueue = []
    game.world.monsters = []
    game.update(1 / 60)
    expect(game.bossClearRepair).toBeGreaterThan(0)
    expect(() => drawOnce(game, 3000)).not.toThrow()
  })

  it('draws while the flippers are mid-flip', () => {
    const game = new Game(3)
    game.start()
    game.setFlipper('left', true)
    game.setFlipper('right', true)
    for (let i = 0; i < 8; i++) game.update(1 / 120)
    expect(() => drawOnce(game, 9000)).not.toThrow()
  })

  it('runs the title idle animation', () => {
    const game = new Game(3)
    const canvas = document.createElement('canvas')
    const renderer = new Renderer(canvas)
    renderer.resize(450, 1)
    renderer.drawIdleDemo(game.world, 1200)
    expect(game.world.flippers.some((f) => f.angle !== f.config.restAngle)).toBe(true)
  })

  it('stops painting floating popups when the setting is off', () => {
    const game = new Game(7)
    game.start()
    // nothing else on this board writes text, so every fillText is a popup
    game.world.spawnQueue = []
    game.world.monsters = []
    game.world.popups.push({ x: 200, y: 300, vy: -40, text: '12', color: '#fff', size: 12, life: 1, maxLife: 1 })

    const canvas = document.createElement('canvas')
    const renderer = new Renderer(canvas)
    renderer.resize(450, 2)
    const texts = () =>
      contexts.reduce(
        (total, ctx) =>
          total +
          (ctx as unknown as { __calls: string[] }).__calls.filter((call) => call.startsWith('fillText')).length,
        0,
      )

    renderer.applySettings({ shake: true, popups: true })
    renderer.draw(game, 1000)
    expect(texts()).toBeGreaterThan(0)

    renderer.applySettings({ shake: false, popups: false })
    const before = texts()
    expect(() => renderer.draw(game, 1000)).not.toThrow()
    expect(texts()).toBe(before)
  })
})
