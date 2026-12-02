/**
 * Frame management and integer-coordinate blitting.
 *
 * A sheet holds a handful of `PixelSprite` frames with an optional per-frame
 * `hold` (in frames) and turns a time value into the frame to show. Blitting
 * always rounds to whole dots, so animation never lands between picture pixels.
 */
import type { PixelSprite } from './PixelSpriteFactory'

export interface SpriteFrame {
  sprite: PixelSprite
  /** Relative frame duration, in animation ticks. Defaults to 1. */
  hold?: number
}

type FrameInput = PixelSprite | SpriteFrame

/** Draws a sprite centred on a dot position, snapped to whole dots. */
export function blitSprite(
  ctx: CanvasRenderingContext2D,
  sprite: PixelSprite,
  x: number,
  y: number,
): void {
  if (!sprite.canvas) return
  ctx.drawImage(
    sprite.canvas,
    Math.round(x - sprite.w / 2),
    Math.round(y - sprite.h / 2),
  )
}

export class SpriteSheet {
  readonly frames: SpriteFrame[]
  readonly fps: number
  readonly loop: boolean
  private readonly total: number

  constructor(frames: FrameInput[], fps = 8, loop = true) {
    if (frames.length === 0) throw new Error('SpriteSheet needs at least one frame')
    this.frames = frames.map((frame) =>
      'sprite' in frame ? { ...frame } : { sprite: frame },
    )
    this.fps = Math.max(0.001, fps)
    this.loop = loop
    this.total = this.frames.reduce((sum, frame) => sum + Math.max(1, frame.hold ?? 1), 0)
  }

  static of(sprite: PixelSprite): SpriteSheet {
    return new SpriteSheet([sprite], 1, false)
  }

  get length(): number {
    return this.frames.length
  }

  /** Frame index for a time in seconds. */
  frameIndexAt(seconds: number): number {
    const tick = Math.max(0, seconds) * this.fps
    let position = this.loop ? tick % this.total : Math.min(tick, this.total - 1)
    for (let i = 0; i < this.frames.length; i++) {
      const hold = Math.max(1, this.frames[i].hold ?? 1)
      if (position < hold) return i
      position -= hold
    }
    return this.frames.length - 1
  }

  at(seconds: number): PixelSprite {
    return this.frames[this.frameIndexAt(seconds)].sprite
  }

  blit(ctx: CanvasRenderingContext2D, seconds: number, x: number, y: number): void {
    blitSprite(ctx, this.at(seconds), x, y)
  }
}
