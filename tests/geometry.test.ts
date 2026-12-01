import { describe, expect, it } from 'vitest'
import {
  circleCircle,
  circleSegment,
  closestPointOnSegment,
  distanceToSegment,
  lerp,
  clamp,
} from '../src/game/geometry'

describe('closestPointOnSegment', () => {
  it('projects a point onto the middle of the segment', () => {
    const p = closestPointOnSegment(0, 5, -10, 0, 10, 0)
    expect(p.x).toBeCloseTo(0)
    expect(p.y).toBeCloseTo(0)
    expect(p.t).toBeCloseTo(0.5)
  })

  it('clamps beyond both ends', () => {
    expect(closestPointOnSegment(-40, 0, 0, 0, 10, 0).x).toBeCloseTo(0)
    expect(closestPointOnSegment(40, 0, 0, 0, 10, 0).x).toBeCloseTo(10)
  })

  it('handles a degenerate segment', () => {
    const p = closestPointOnSegment(3, 4, 1, 1, 1, 1)
    expect(p).toEqual({ x: 1, y: 1, t: 0 })
  })
})

describe('circleSegment (capsule)', () => {
  it('returns null when the circle is out of reach', () => {
    expect(circleSegment(3, 0, 5, 10, -10, 10, 10)).toBeNull()
  })

  it('reports penetration and normal pointing at the circle', () => {
    const hit = circleSegment(3, 0, 5, 10, -10, 10, 10)
    expect(hit).toBeNull()
    const touch = circleSegment(6, 0, 5, 10, -10, 10, 10)
    expect(touch).not.toBeNull()
    expect(touch!.nx).toBeCloseTo(-1)
    expect(touch!.ny).toBeCloseTo(0)
    expect(touch!.depth).toBeCloseTo(1)
  })

  it('accounts for the segment radius', () => {
    const thin = circleSegment(0, 0, 5, 10, -10, 10, 10, 0)
    const thick = circleSegment(0, 0, 5, 10, -10, 10, 10, 6)
    expect(thin).toBeNull()
    expect(thick).not.toBeNull()
    expect(thick!.depth).toBeCloseTo(1)
  })

  it('pushes out of the segment from the endpoint', () => {
    const hit = circleSegment(12, 2, 6, 0, 0, 10, 0, 0)
    expect(hit).not.toBeNull()
    expect(hit!.nx).toBeGreaterThan(0)
    expect(hit!.depth).toBeGreaterThan(0)
  })
})

describe('circleCircle', () => {
  it('misses when separated', () => {
    expect(circleCircle(0, 0, 5, 20, 0, 5)).toBeNull()
  })

  it('normal points from A to B', () => {
    const hit = circleCircle(0, 0, 5, 8, 0, 5)
    expect(hit).not.toBeNull()
    expect(hit!.nx).toBeCloseTo(1)
    expect(hit!.ny).toBeCloseTo(0)
    expect(hit!.depth).toBeCloseTo(2)
  })

  it('handles perfectly overlapping centres', () => {
    const hit = circleCircle(0, 0, 5, 0, 0, 5)
    expect(hit).not.toBeNull()
    expect(hit!.depth).toBeCloseTo(10)
  })
})

describe('small helpers', () => {
  it('distanceToSegment', () => {
    expect(distanceToSegment(0, 3, -10, 0, 10, 0)).toBeCloseTo(3)
    expect(distanceToSegment(20, 0, 0, 0, 10, 0)).toBeCloseTo(10)
  })

  it('clamp and lerp', () => {
    expect(clamp(12, 0, 10)).toBe(10)
    expect(clamp(-2, 0, 10)).toBe(0)
    expect(lerp(10, 20, 0.25)).toBe(12.5)
  })
})
