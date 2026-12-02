import { describe, expect, it } from 'vitest'
import { Game, WAVE_CLEAR_DELAY } from '../src/game/game'
import { GATE_MAX_HP } from '../src/game/constants'

function started(seed = 1234): Game {
  const game = new Game(seed)
  game.start()
  return game
}

/** Kills the wave off and waits out the victory beat, so the draft is open. */
function clearWave(game: Game): void {
  game.world.spawnQueue = []
  game.world.monsters = []
  game.update(1 / 60)
  for (let t = 0; t < WAVE_CLEAR_DELAY + 0.05; t += 1 / 60) game.update(1 / 60)
}

describe('Game state machine', () => {
  it('starts on the title screen', () => {
    const game = new Game(7)
    expect(game.phase).toBe('title')
    expect(game.wave).toBe(0)
  })

  it('start() puts a ball in play and schedules wave 1', () => {
    const game = started()
    expect(game.phase).toBe('playing')
    expect(game.wave).toBe(1)
    expect(game.world.balls.length).toBe(1)
    expect(game.world.spawnQueue.length).toBeGreaterThan(0)
    expect(game.world.gate.hp).toBe(GATE_MAX_HP)
  })

  it('advances the simulation while playing', () => {
    const game = started()
    const ball = game.world.balls[0]
    const y0 = ball.y
    game.update(0.25)
    expect(ball.y).not.toBe(y0)
    expect(game.runTime).toBeCloseTo(0.25, 2)
  })

  it('freezes the board while paused', () => {
    const game = started()
    game.pause()
    const ball = game.world.balls[0]
    const y0 = ball.y
    game.update(0.4)
    expect(ball.y).toBe(y0)
    game.resume()
    game.update(0.1)
    expect(ball.y).not.toBe(y0)
  })

  it('spawns the first monsters a second into the wave', () => {
    const game = started()
    expect(game.world.monsters.length).toBe(0)
    for (let i = 0; i < 130 && game.world.monsters.length === 0; i++) game.update(1 / 60)
    expect(game.world.monsters.length).toBeGreaterThan(0)
  })

  it('offers three upgrade cards one second after a wave is cleared', () => {
    const game = started()
    clearWave(game)
    expect(game.phase).toBe('upgrade')
    expect(game.offers.length).toBe(3)
  })

  it('keeps the table playing for a second after the last monster dies', () => {
    const game = started()
    game.world.spawnQueue = []
    game.world.monsters = []
    game.update(1 / 60)
    // not cut off mid-flight: still playing, with the victory beat running
    expect(game.phase).toBe('playing')
    expect(game.clearDelay).toBeGreaterThan(WAVE_CLEAR_DELAY - 0.05)
    expect(game.clearDelay).toBeLessThanOrEqual(WAVE_CLEAR_DELAY)
    // the clear is announced at the kill, not when the draft finally opens
    expect(game.drainEvents().some((e) => e.type === 'waveClear' && e.value === 1)).toBe(true)

    const ball = game.world.balls[0] ?? game.world.launchBall()
    const y0 = ball.y
    game.update(0.2)
    expect(ball.y).not.toBe(y0)
    expect(game.clearDelay).toBeCloseTo(WAVE_CLEAR_DELAY - 0.2, 1)
  })

  it('opens the draft exactly one second after the clear, not before', () => {
    const game = started()
    game.world.spawnQueue = []
    game.world.monsters = []
    game.update(1 / 60)

    // 0.9s in: still the victory beat
    for (let t = 0; t < 0.85; t += 1 / 60) game.update(1 / 60)
    expect(game.phase).toBe('playing')

    // past 1.0s: the cards are up and the phase has moved on
    for (let t = 0; t < 0.25; t += 1 / 60) game.update(1 / 60)
    expect(game.phase).toBe('upgrade')
    expect(game.clearDelay).toBe(0)
  })

  it('drops the victory beat when the gate falls during it', () => {
    const game = started()
    clearWave(game)
    expect(game.phase).toBe('upgrade')
    game.chooseUpgrade(game.offers[0].id)
    game.world.spawnQueue = []
    game.world.monsters = []
    game.update(1 / 60)
    game.world.gate.hp = 0
    game.update(1 / 60)
    expect(game.phase).toBe('gameover')
  })

  it('applies the chosen card and starts the next wave', () => {
    const game = started()
    clearWave(game)
    const picked = game.offers[0].id
    const card = game.chooseUpgrade(picked)
    expect(card).not.toBeNull()
    expect(game.phase).toBe('playing')
    expect(game.wave).toBe(2)
    expect(game.state.stacks[picked]).toBe(1)
    expect(game.world.spawnQueue.length).toBeGreaterThan(0)
    expect(game.offers.length).toBe(0)
  })

  it('ignores unknown upgrade ids', () => {
    const game = started()
    clearWave(game)
    expect(game.chooseUpgrade('nope')).toBeNull()
    expect(game.phase).toBe('upgrade')
    expect(game.wave).toBe(1)
  })

  it('ends the run when the gate falls', () => {
    const game = started()
    game.world.gate.hp = 0
    game.update(1 / 60)
    expect(game.phase).toBe('gameover')
    expect(game.drainEvents().some((e) => e.type === 'gameOver')).toBe(true)
    expect(game.bestScore).toBe(game.world.score)
  })

  it('restart resets the world and the draft', () => {
    const game = started()
    game.world.score = 500
    game.state.stacks.gate_repair = 2
    game.restart()
    expect(game.phase).toBe('playing')
    expect(game.wave).toBe(1)
    expect(game.world.score).toBe(0)
    expect(game.state.stacks).toEqual({})
    expect(game.world.balls.length).toBe(1)
  })

  it('reports a run summary', () => {
    const game = started()
    game.world.score = 42
    game.world.kills = 3
    const summary = game.summary
    expect(summary.wave).toBe(1)
    expect(summary.score).toBe(42)
    expect(summary.kills).toBe(3)
    expect(summary.gateHp).toBe(GATE_MAX_HP)
    expect(summary.time).toBeGreaterThanOrEqual(0)
  })

  it('does nothing for flippers or nudges outside play', () => {
    const game = new Game(3)
    expect(game.nudge(0)).toBe(false)
    game.setFlipper('left', true)
    expect(game.world.flippers[0].active).toBe(false)
  })
})

describe('boss wave clear repair', () => {
  /** Clears whatever wave `game` is on by emptying its queue and field. */
  function clearAs(game: Game, wave: number, gateHp: number): void {
    game.wave = wave
    game.world.wave = wave
    game.world.gate.hp = gateHp
    game.world.spawnQueue = []
    game.world.monsters = []
    game.update(1 / 60)
  }

  it('patches the gate by 15 HP when a boss wave is cleared', () => {
    const game = started(77)
    clearAs(game, 5, 55)
    expect(game.phase).toBe('playing')
    expect(game.clearDelay).toBeGreaterThan(0)
    expect(game.bossClearRepair).toBe(15)
    expect(game.world.gate.hp).toBe(70)
    const events = game.drainEvents()
    expect(events.some((e) => e.type === 'waveClear' && e.value === 5)).toBe(true)
    expect(events.some((e) => e.type === 'bossRepair' && e.value === 15)).toBe(true)
  })

  it('repairs every boss wave, not just the first', () => {
    const game = started(78)
    clearAs(game, 10, 40)
    expect(game.bossClearRepair).toBe(15)
    expect(game.world.gate.hp).toBe(55)
  })

  it('leaves the gate alone on a normal wave', () => {
    const game = started(79)
    clearAs(game, 4, 55)
    expect(game.bossClearRepair).toBe(0)
    expect(game.world.gate.hp).toBe(55)
    expect(game.drainEvents().some((e) => e.type === 'bossRepair')).toBe(false)
  })

  it('books only the HP the gate actually took', () => {
    const game = started(80)
    clearAs(game, 5, GATE_MAX_HP - 4)
    expect(game.bossClearRepair).toBe(4)
    expect(game.world.gate.hp).toBe(GATE_MAX_HP)
  })
})

describe('a played wave', () => {
  /** A simple bot: flips when a ball is about to reach a flipper. */
  function bot(game: Game): void {
    const world = game.world
    const pairs: ['left' | 'right', number, number][] = [
      ['left', 0, 1],
      ['right', 1, -1],
    ]
    for (const [side, index, dir] of pairs) {
      const flipper = world.flippers[index]
      const tip = flipper.tip
      const press = world.balls.some((ball) => {
        if (ball.vy < -50) return false
        const nearLane =
          ball.y > flipper.pivot.y - 130 &&
          ball.y < flipper.pivot.y + 40 &&
          ball.x > Math.min(flipper.pivot.x, tip.x) - 26 &&
          ball.x < Math.max(flipper.pivot.x, tip.x) + 26
        return nearLane && (ball.x - flipper.pivot.x) * dir > -10
      })
      game.setFlipper(side, press)
    }
  }

  it('gives the table a one-second victory beat before the draft in real play', () => {
    const game = started(424242)
    let clearAt = -1
    let upgradeAt = -1
    for (let frames = 0; frames < 60 * 75 && game.phase !== 'gameover'; frames++) {
      bot(game)
      game.update(1 / 60)
      for (const event of game.drainEvents()) {
        if (event.type === 'waveClear') clearAt = game.runTime
      }
      if (game.phase === 'upgrade') {
        upgradeAt = game.runTime
        break
      }
    }
    expect(game.phase).toBe('upgrade')
    expect(clearAt).toBeGreaterThan(0)
    // announced at the last kill, drafted one second later (± one frame)
    expect(upgradeAt - clearAt).toBeGreaterThan(0.97)
    expect(upgradeAt - clearAt).toBeLessThan(1.08)
  })

  it('clears wave 1 with a bot and reaches the reward draft', () => {
    const game = started(424242)
    let frames = 0
    while (frames < 60 * 75 && game.wave < 2 && game.phase !== 'gameover') {
      bot(game)
      game.update(1 / 60)
      game.drainEvents()
      if (game.phase === 'upgrade') game.chooseUpgrade(game.offers[0].id)
      frames += 1
    }
    expect(game.phase).not.toBe('gameover')
    expect(game.wave).toBeGreaterThanOrEqual(2)
    expect(game.world.kills).toBeGreaterThan(0)
    expect(game.world.score).toBeGreaterThan(0)
  })

  it('survives a few seconds of simulated play without breaking', () => {
    const game = started(2026)
    for (let i = 0; i < 600; i++) {
      if (i % 33 === 0) game.setFlipper('left', true)
      if (i % 33 === 6) game.setFlipper('left', false)
      if (i % 29 === 0) game.setFlipper('right', true)
      if (i % 29 === 9) game.setFlipper('right', false)
      if (i % 240 === 0) game.nudge(0)
      game.update(1 / 60)
      if (game.phase === 'upgrade') {
        game.chooseUpgrade(game.offers[0].id)
      }
      if (game.phase === 'gameover') break
      for (const monster of game.world.monsters) {
        expect(Number.isFinite(monster.x)).toBe(true)
        expect(monster.hp).toBeLessThanOrEqual(monster.maxHp)
      }
    }
    expect(['playing', 'upgrade', 'gameover']).toContain(game.phase)
    expect(game.runTime).toBeGreaterThan(0)
  })
})
