import { describe, expect, it } from 'vitest'
import { FLIPPER_LEFT, FLIPPER_RIGHT } from '../src/game/constants'
import { Flipper, FLIPPER_SWING_REACH, flipperCollisionRadius } from '../src/game/flipper'

function makeLeft(): Flipper {
  return new Flipper({
    pivot: { ...FLIPPER_LEFT.pivot },
    length: FLIPPER_LEFT.length,
    thickness: FLIPPER_LEFT.thickness,
    restAngle: FLIPPER_LEFT.restAngle,
    activeAngle: FLIPPER_LEFT.activeAngle,
  })
}

function makeRight(): Flipper {
  return new Flipper({
    pivot: { ...FLIPPER_RIGHT.pivot },
    length: FLIPPER_RIGHT.length,
    thickness: FLIPPER_RIGHT.thickness,
    restAngle: FLIPPER_RIGHT.restAngle,
    activeAngle: FLIPPER_RIGHT.activeAngle,
  })
}

describe('Flipper', () => {
  it('starts at rest and points inward/downward', () => {
    const flipper = makeLeft()
    expect(flipper.angle).toBeCloseTo(FLIPPER_LEFT.restAngle)
    expect(flipper.tip.x).toBeGreaterThan(flipper.pivot.x)
    expect(flipper.tip.y).toBeGreaterThan(flipper.pivot.y)
  })

  it('mirrors the right flipper', () => {
    const flipper = makeRight()
    expect(flipper.tip.x).toBeLessThan(flipper.pivot.x)
    expect(flipper.tip.y).toBeGreaterThan(flipper.pivot.y)
  })

  it('flips up when pressed and back down when released', () => {
    const flipper = makeLeft()
    const restTipY = flipper.tip.y
    flipper.press()
    for (let i = 0; i < 3; i++) flipper.update(1 / 120)
    expect(flipper.angularVelocity).toBeLessThan(0)
    expect(flipper.tip.y).toBeLessThan(restTipY)

    for (let i = 0; i < 20; i++) flipper.update(1 / 120)
    expect(flipper.angle).toBeCloseTo(FLIPPER_LEFT.activeAngle)

    flipper.release()
    for (let i = 0; i < 30; i++) flipper.update(1 / 120)
    expect(flipper.angle).toBeCloseTo(FLIPPER_LEFT.restAngle)
    expect(flipper.angularVelocity).toBeCloseTo(0)
  })

  it('moves at a bounded angular speed', () => {
    const flipper = makeLeft()
    flipper.press()
    flipper.update(1 / 120, 10)
    expect(Math.abs(flipper.angularVelocity)).toBeLessThanOrEqual(10.0001)
  })

  it('surface velocity of an upward flip pushes the ball upward', () => {
    const flipper = makeLeft()
    flipper.press()
    for (let i = 0; i < 3; i++) flipper.update(1 / 120)
    const tip = flipper.tip
    const v = flipper.pointVelocity(tip.x, tip.y)
    expect(v.y).toBeLessThan(0)
  })

  it('scales its length with upgrades', () => {
    const flipper = makeLeft()
    const before = flipper.length
    flipper.lengthScale = 1.2
    expect(flipper.length).toBeCloseTo(before * 1.2)
  })

  it('keeps the raised swing reach a touch wider than the resting rubber', () => {
    const flipper = makeLeft()
    const resting = flipperCollisionRadius(flipper.radius, false)
    const swinging = flipperCollisionRadius(flipper.radius, true)
    expect(resting).toBeCloseTo(FLIPPER_LEFT.thickness / 2)
    expect(swinging - resting).toBeCloseTo(FLIPPER_SWING_REACH)
    // generous enough to forgive a graze, small enough to stay a pixel of slack
    expect(FLIPPER_SWING_REACH).toBeGreaterThanOrEqual(1.5)
    expect(FLIPPER_SWING_REACH).toBeLessThanOrEqual(2)
  })
})
