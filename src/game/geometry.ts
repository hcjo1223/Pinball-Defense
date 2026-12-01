/** 2D vector helpers and circle/segment collision primitives used by the physics. */

export interface Vec {
  x: number
  y: number
}

export function len(x: number, y: number): number {
  return Math.hypot(x, y)
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export interface SegmentHit {
  /** Unit normal pointing from the segment toward the circle centre. */
  nx: number
  ny: number
  /** Point on the segment closest to the circle centre. */
  px: number
  py: number
  /** How far the circle overlaps the segment, >= 0. */
  depth: number
}

/** Closest point on segment AB to point P, plus the clamped parameter t. */
export function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number; t: number } {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return { x: ax, y: ay, t: 0 }
  let t = ((px - ax) * dx + (py - ay) * dy) / lengthSq
  t = clamp(t, 0, 1)
  return { x: ax + dx * t, y: ay + dy * t, t }
}

/**
 * Circle vs. capsule (segment with radius `segmentRadius`).
 * Returns null when there is no overlap.
 */
export function circleSegment(
  cx: number,
  cy: number,
  radius: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  segmentRadius = 0,
): SegmentHit | null {
  const closest = closestPointOnSegment(cx, cy, ax, ay, bx, by)
  let dx = cx - closest.x
  let dy = cy - closest.y
  let dist = Math.hypot(dx, dy)
  const reach = radius + segmentRadius
  if (dist > reach) return null
  if (dist < 1e-6) {
    // Degenerate: circle centre sits on the segment, use the segment normal.
    const sx = bx - ax
    const sy = by - ay
    const l = Math.hypot(sx, sy) || 1
    dx = -sy / l
    dy = sx / l
    dist = 0
  } else {
    dx /= dist
    dy /= dist
  }
  return { nx: dx, ny: dy, px: closest.x, py: closest.y, depth: reach - dist }
}

export interface CircleHit {
  nx: number
  ny: number
  depth: number
}

/** Circle vs. circle. Normal points from A toward B. */
export function circleCircle(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): CircleHit | null {
  const dx = bx - ax
  const dy = by - ay
  const dist = Math.hypot(dx, dy)
  const reach = ar + br
  if (dist > reach) return null
  if (dist < 1e-6) return { nx: 1, ny: 0, depth: reach }
  return { nx: dx / dist, ny: dy / dist, depth: reach - dist }
}

/** Distance from point P to segment AB. */
export function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const c = closestPointOnSegment(px, py, ax, ay, bx, by)
  return Math.hypot(px - c.x, py - c.y)
}
