/**
 * Pixel renderer.
 *
 * The game is simulated in the 450 x 800 logical space, but every frame is
 * painted into a 225 x 400 offscreen "dot" canvas and then scaled up with
 * nearest-neighbour sampling (`imageSmoothingEnabled = false`, integer backing
 * store, `image-rendering: pixelated` in CSS). All positions are snapped to the
 * dot grid before they reach a draw call, so the art stays crisp at any size.
 *
 * Art sources live in `./sprites` (dot maps) and `./tiles` (terrain), and the
 * static board is cached in `./tiles`' `paintBoard`.
 */
import {
  FIELD_CX,
  FIELD_RIGHT,
  FLIPPER_LEFT,
  FLIPPER_RIGHT,
  GATE,
  H,
  LANE,
  MACHINE_SLOTS,
  PLAY,
  RAMP_LEFT,
  RAMP_SLOPE,
  SPAWN,
  W,
  WALL_R,
} from './constants'
import type { Flipper } from './flipper'
import { WAVE_CLEAR_DELAY, type Game } from './game'
import type { Machine } from './machines'
import { WIZARD_CAST_ANIM, WIZARD_AURA_RADIUS } from './monster'
import type { GameSettings } from './settings'
import type { World } from './world'
import { blend } from './color'
import {
  DOT_H,
  DOT_W,
  dotDisc,
  dotLine,
  dotRing,
  fillDots,
  snap,
  toDots,
} from '../render/pixels'
import { blitSprite } from '../render/SpriteSheet'
import { ballSkin, buildSpriteLibrary, type SpriteLibrary } from '../render/sprites'
import { GATE_DOTS, drawSlot, paintBoard } from '../render/tiles'

const C = {
  iron: '#20252c',
  stone: '#5f6875',
  stoneLit: '#b9c2cf',
  torch: '#ffb347',
  wood: '#5f6875',
  woodLit: '#6e7885',
  woodDark: '#39404a',
  rubber: '#ef7a2f',
  rubberLit: '#ffab5e',
  metal: '#8b94a1',
  metalLit: '#d6dee9',
  ink: '#12151b',
}

/** Angle quantisation for flippers: 96 steps keeps the staircase tidy. */
const FLIPPER_STEP = (Math.PI * 2) / 96

export class Renderer {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private pixel: HTMLCanvasElement
  private pctx: CanvasRenderingContext2D
  private bg: HTMLCanvasElement | null = null
  private art: SpriteLibrary
  /** Settings screen: shake and floating numbers can be switched off. */
  private fx = { shake: true, popups: true }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas context is not available')
    this.ctx = ctx

    this.pixel = document.createElement('canvas')
    this.pixel.width = DOT_W
    this.pixel.height = DOT_H
    const pctx = this.pixel.getContext('2d')
    if (!pctx) throw new Error('2D canvas context is not available')
    this.pctx = pctx
    this.pctx.imageSmoothingEnabled = false
    this.art = buildSpriteLibrary()
  }

  /**
   * Fits the display canvas. The backing store is a whole-number multiple of
   * the dot canvas so no dot is ever a fraction of a pixel, and CSS scales the
   * result to the stage box. The canvas has no ratio and no size of its own: it
   * takes the stage's box as it comes (`inset: 0` + `width/height: 100%` in
   * style.css), so a phone's full-width stage is covered edge to edge and a
   * desktop's 9:16 stage is respected by the stage rule, not by a letterbox
   * painted here.
   *
   * Only the backing store is touched here. An inline `style.width/height` in
   * CSS pixels is deliberately never written: it outlives the layout that
   * produced it, so after Safari settles a toolbar (or the page is pinched) the
   * canvas keeps drawing at the old, larger box and the board's right edge —
   * the KILL chip and the plunger lane — slides off the glass.
   */
  resize(cssWidth: number, dpr: number): void {
    const wanted = cssWidth * Math.min(dpr, 2.5)
    const factor = Math.max(1, Math.round(wanted / DOT_W))
    this.canvas.width = DOT_W * factor
    this.canvas.height = DOT_H * factor
    this.ctx.imageSmoothingEnabled = false
    this.buildBackground()
  }

  /**
   * Cosmetic options from the settings screen. Turning shake or popups off is
   * purely visual: the simulation keeps producing the same effects, the
   * renderer just stops drawing them, so switching back on mid-run shows the
   * table exactly as it would have been.
   */
  applySettings(settings: Pick<GameSettings, 'shake' | 'popups'>): void {
    this.fx.shake = settings.shake
    this.fx.popups = settings.popups
  }

  private buildBackground(): void {
    const c = document.createElement('canvas')
    c.width = DOT_W
    c.height = DOT_H
    const g = c.getContext('2d')
    if (!g) {
      this.bg = null
      return
    }
    g.imageSmoothingEnabled = false
    paintBoard(g)
    this.bg = c
  }

  // --------------------------------------------------------------- frame ---

  draw(game: Game, now: number): void {
    const p = this.pctx
    createTransform(p)
    p.clearRect(0, 0, DOT_W, DOT_H)

    const world = game.world
    const shake = this.fx.shake ? this.shakeOffset(world.shake, now) : { x: 0, y: 0 }

    p.save()
    p.translate(shake.x, shake.y)

    if (this.bg) p.drawImage(this.bg, 0, 0)
    else paintBoard(p)

    this.drawPlunger(p, world, now)
    this.drawPortal(p, world, now)
    this.drawSlots(p, world)
    this.drawGate(p, world, now)
    this.drawMachines(p, world, now)
    this.drawMonsters(p, world, now)
    this.drawArrows(p, world)
    this.drawBalls(p, world, now)
    this.drawFlippers(p, world, now)
    this.drawShockwaves(p, world)
    this.drawSlashes(p, world)
    this.drawArcs(p, world)
    this.drawParticles(p, world)
    if (this.fx.popups) this.drawPopups(p, world)
    p.restore()

    // The victory beat's banner sits above the shake so it stays readable while
    // the last shot ricochets around underneath it.
    if (game.phase === 'playing' && game.clearDelay > 0) this.drawClearBanner(p, game, now)

    this.drawEdgeShade(p)
    if (game.phase === 'title') this.drawTitleShade(p, now)
    if (game.hitstop > 0) this.drawHitstop(p)

    this.present()
  }

  private present(): void {
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.drawImage(this.pixel, 0, 0, this.canvas.width, this.canvas.height)
  }

  /** Screen shake quantised to whole dots (never more than two). */
  private shakeOffset(shake: number, now: number): { x: number; y: number } {
    if (shake < 0.6) return { x: 0, y: 0 }
    const amp = Math.min(2, Math.ceil(shake / 4))
    return {
      x: Math.max(-2, Math.min(2, Math.round(Math.sin(now * 0.06) * amp))),
      y: Math.max(-2, Math.min(2, Math.round(Math.cos(now * 0.051) * amp))),
    }
  }

  // ------------------------------------------------------------- pieces ----

  private drawPortal(p: CanvasRenderingContext2D, world: World, now: number): void {
    const cx = snap(SPAWN.x)
    const cy = snap(SPAWN.y - 14)
    const pulse = 0.6 + Math.sin(now * 0.003) * 0.4

    // spawn flash: the queue tells us when the next monster drops
    let flash = 0
    if (world.spawnQueue.length > 0) {
      const wait = world.spawnQueue[0].at - world.waveElapsed
      if (wait < 0.28) flash = 1 - Math.max(0, wait) / 0.28
    }

    p.globalAlpha = 0.32 + pulse * 0.3
    dotRing(p, cx, cy, 22 + pulse * 2, 13 + pulse, 36)
    p.globalAlpha = 0.5
    dotRing(p, cx, cy, 15, 9, 30)
    p.globalAlpha = 1

    this.art.portal.blit(p, now / 1000, cx, cy)

    if (flash > 0) {
      p.globalAlpha = 0.25 + flash * 0.5
      p.fillStyle = '#ffd6ff'
      dotRing(p, cx, cy, 12 + flash * 16, 8 + flash * 11, 40)
      p.globalAlpha = 1
    }

    // remaining spawns this wave, as a tiny pixel tally
    const remaining = world.spawnQueue.length
    if (world.wave > 0 && remaining > 0) {
      p.fillStyle = 'rgba(255, 214, 255, 0.8)'
      const digits = String(remaining)
      const font = '6px "Galmuri11", "DungGeunMo", monospace'
      p.font = font
      p.textAlign = 'center'
      p.fillText(digits, cx, cy + 13)
    }
  }

  /**
   * The plunger lane's spring: a coil that squashes under the charge and snaps
   * back when the shot leaves. Drawn under the ball so the ball rides the plate.
   */
  private drawPlunger(p: CanvasRenderingContext2D, world: World, now: number): void {
    const x0 = snap(LANE.innerX + WALL_R) + 1
    const x1 = snap(PLAY.right) - 1
    const midX = Math.round((x0 + x1) / 2)
    const plateY = snap(LANE.plateY + world.plunger.squash)
    const floorY = snap(LANE.floorY)
    const squash = world.plunger.squash

    // shaft and coil: alternating bars so the spring reads as a coiled rod
    p.fillStyle = '#20252c'
    fillDots(p, midX - 1, plateY + 3, 2, Math.max(1, floorY - plateY - 3))
    for (let y = plateY + 3; y < floorY - 1; y += 2) {
      const wide = (y - plateY) % 4 === 1 ? 0 : 1
      p.fillStyle = '#6f7885'
      fillDots(p, x0 + 2 + wide, y, x1 - x0 - 4 - wide * 2, 1)
      p.fillStyle = '#c3cbd6'
      fillDots(p, x0 + 3 + wide, y, Math.max(1, x1 - x0 - 8 - wide * 2), 1)
    }

    // plate (the ball sits on this)
    p.fillStyle = '#20252c'
    fillDots(p, x0 - 1, plateY, x1 - x0 + 2, 4)
    p.fillStyle = '#d6dee9'
    fillDots(p, x0, plateY, x1 - x0, 2)
    p.fillStyle = '#6f7885'
    fillDots(p, x0, plateY + 2, x1 - x0, 1)

    // launch streaks while the spring snaps back
    const firing = world.plunger.phase === 'release'
    const charge = world.plunger.phase === 'charge' ? world.plunger.t : 0
    if (firing || charge > 0.05) {
      const strength = firing ? 1 - world.plunger.t : charge
      p.globalAlpha = 0.25 + strength * 0.45
      p.fillStyle = firing ? '#bde9ff' : '#ffd166'
      for (let i = 0; i < 3; i++) {
        const lineY = plateY - 4 - i * 4 - Math.round((now / 40) % 4)
        fillDots(p, x0 + 2 + i * 4, lineY, 3, 1)
      }
      p.globalAlpha = 1
    }
    if (Math.abs(squash) > 0.4) {
      p.fillStyle = 'rgba(255, 209, 102, 0.5)'
      fillDots(p, x0, plateY + 4, x1 - x0, 1)
    }
  }

  private drawSlots(p: CanvasRenderingContext2D, world: World): void {
    for (const slot of MACHINE_SLOTS) {
      const occupied = world.machines.some((m) => m.x === slot.x && m.y === slot.y)
      drawSlot(p, snap(slot.x), snap(slot.y), occupied)
    }
  }

  private drawGate(p: CanvasRenderingContext2D, world: World, now: number): void {
    const ratio = Math.max(0, world.gate.hp / world.gate.maxHp)
    const stage = ratio > 0.5 ? 0 : ratio > 0.25 ? 1 : 2
    const { left, right, top, bottom } = GATE_DOTS
    const flash = world.gate.flash

    // door planks
    const innerLeft = left + 2
    const innerRight = right - 2
    const innerTop = top + 7
    for (let x = innerLeft; x < innerRight; x += 4) {
      p.fillStyle = (x / 4) % 2 === 0 ? C.wood : C.woodLit
      p.fillRect(x, innerTop, 3, bottom - innerTop)
      p.fillStyle = C.woodDark
      p.fillRect(x + 3, innerTop, 1, bottom - innerTop)
    }

    // iron bands
    p.fillStyle = C.ink
    for (const y of [innerTop + 4, innerTop + 16, innerTop + 26]) {
      p.fillRect(innerLeft, y, innerRight - innerLeft, 2)
    }
    p.fillStyle = C.metalLit
    for (const y of [innerTop + 4, innerTop + 16, innerTop + 26]) {
      p.fillRect(innerLeft + 2, y, innerRight - innerLeft - 4, 1)
    }

    // damage: 50% -> cracks, 25% -> holes and broken planks
    if (stage >= 1) {
      p.fillStyle = C.ink
      dotLine(p, innerLeft + 6, innerTop + 2, innerLeft + 12, innerTop + 13, 1)
      dotLine(p, innerRight - 9, innerTop + 9, innerRight - 4, innerTop + 20, 1)
      // a split plank
      fillDots(p, innerLeft + 9, innerTop + 6, 3, 5)
      p.fillStyle = C.woodDark
      fillDots(p, innerLeft + 9, innerTop + 11, 2, 2)
    }
    if (stage >= 2) {
      p.fillStyle = C.ink
      fillDots(p, innerLeft, innerTop + 1, 9, 9)
      fillDots(p, innerRight - 10, innerTop + 14, 10, 11)
      fillDots(p, innerLeft + 13, innerTop + 22, 7, 3)
      // splintered plank ends framing the holes
      p.fillStyle = C.woodDark
      fillDots(p, innerLeft + 8, innerTop + 4, 2, 6)
      fillDots(p, innerRight - 12, innerTop + 18, 2, 7)
      fillDots(p, innerLeft + 12, innerTop + 20, 3, 2)
    }

    // rim highlight, brighter right after a hit
    p.fillStyle = stage === 0 ? '#b9c2cf' : stage === 1 ? '#e0a63c' : '#d6604f'
    p.fillRect(innerLeft, innerTop, innerRight - innerLeft, 1)
    if (flash > 0.05) {
      p.globalAlpha = Math.min(0.8, flash)
      p.fillStyle = '#ffffff'
      p.fillRect(innerLeft, innerTop, innerRight - innerLeft, 1)
      p.fillRect(innerLeft, innerTop, 1, bottom - innerTop)
      p.fillRect(innerRight - 1, innerTop, 1, bottom - innerTop)
      p.globalAlpha = 1
    }

    // crest
    const crestColor = stage === 0 ? '#6fd0f0' : stage === 1 ? '#ffb347' : '#ff6b7a'
    p.fillStyle = crestColor
    fillDots(p, GATE_DOTS.cx - 2, bottom - 8, 4, 2)
    fillDots(p, GATE_DOTS.cx - 1, bottom - 6, 2, 3)

    // torches flanking the gate, standing on the castle ramps: one measurement
    // mirrored in FIELD_CX, so the pair sits the same distance either side. The
    // height is taken off the ramp line itself (minus the stone coping), so the
    // flame always sits on the masonry rather than half inside it. Everything
    // here is drawn in dot space, the same space the sprite sits in.
    const flameFrame = Math.floor(now / 140) % 4
    const torchX = 120
    for (const tx of [FIELD_CX - torchX, FIELD_CX + torchX] as const) {
      // same distance in from the near wall on either side, so the two flames
      // stand at the same height on their mirrored ramps
      const fromWall = Math.min(tx - PLAY.left, FIELD_RIGHT - tx)
      const torchY = RAMP_LEFT.ay + fromWall * RAMP_SLOPE - 9
      const dx = snap(tx)
      const dy = snap(torchY)
      p.fillStyle = '#20252c'
      p.fillRect(dx - 1, dy + 1, 2, 4)
      p.fillStyle = '#5b6470'
      p.fillRect(dx - 2, dy + 1, 4, 1)
      p.globalAlpha = 0.55 + Math.sin(now * 0.017 + tx) * 0.2
      p.fillStyle = 'rgba(255, 178, 88, 0.6)'
      dotDisc(p, dx, dy - 1, 3)
      p.globalAlpha = 1
      blitSprite(p, this.art.torch.frames[flameFrame].sprite, dx, dy - 3)
    }
  }

  private drawMachines(p: CanvasRenderingContext2D, world: World, now: number): void {
    for (const machine of world.machines) {
      const x = snap(machine.x)
      const y = snap(machine.y)
      const flash = machine.flash
      switch (machine.type) {
        case 'bumper': {
          const sprite =
            flash > 0.66 ? this.art.bumper[2] : flash > 0.33 ? this.art.bumper[1] : this.art.bumper[0]
          if (flash > 0.02) {
            p.globalAlpha = 0.25 + flash * 0.5
            p.fillStyle = '#9fe9ff'
            dotRing(p, x, y, 11 + (1 - flash) * 14, 11 + (1 - flash) * 14, 40)
            p.globalAlpha = 1
          }
          blitSprite(p, sprite, x, y)
          // hub + bolts so the bumper reads as hardware, not a loose ball
          p.fillStyle = '#0b1d2e'
          dotRing(p, x, y, 5, 5, 16)
          p.fillStyle = '#ffffff'
          p.fillRect(x, y, 1, 1)
          p.fillStyle = '#8fd8f6'
          p.fillRect(x - 7, y, 1, 1)
          p.fillRect(x + 7, y, 1, 1)
          p.fillRect(x, y - 7, 1, 1)
          p.fillRect(x, y + 7, 1, 1)
          break
        }
        case 'coil': {
          blitSprite(p, this.art.coil, x, y)
          const spin = Math.floor(now / 90 + machine.phase * 10) % 4
          p.globalAlpha = 0.55
          blitSprite(p, this.art.bolt, x, y)
          p.globalAlpha = 1
          if (flash > 0.02) {
            p.globalAlpha = 0.6 + flash * 0.4
            blitSprite(p, this.art.bolt, x + (spin % 2 === 0 ? 1 : -1), y - 1)
            p.fillStyle = '#e8e2ff'
            p.fillRect(x - 5 + spin, y - 6, 1, 1)
            p.fillRect(x + 4 - spin, y + 5, 1, 1)
            p.globalAlpha = 1
          }
          p.fillStyle = flash > 0.1 ? '#ffffff' : '#c9c0ff'
          p.fillRect(x, y, 1, 1)
          break
        }
        case 'furnace': {
          blitSprite(p, this.art.furnace, x, y)
          const frame = Math.floor(now / 120 + machine.phase * 6) % 4
          const mouthY = y + 1
          for (const offset of [-5, 0, 5]) {
            const f = (frame + (offset === 0 ? 0 : offset < 0 ? 1 : 3)) % 4
            blitSprite(p, this.art.flame.frames[f].sprite, x + offset, mouthY)
          }
          if (flash > 0.05) {
            p.globalAlpha = 0.5 * flash
            p.fillStyle = '#ffb347'
            dotDisc(p, x, y, 8)
            p.globalAlpha = 1
          }
          break
        }
        case 'accelerator': {
          blitSprite(p, this.art.accelerator, x, y)
          const t = (now / 90 + machine.phase * 20) % 3
          for (let i = 0; i < 3; i++) {
            const phase = Math.floor((t + i) % 3)
            const ax = x + (i - 1) * 4
            const ay = y + 3 - phase * 3
            p.globalAlpha = 0.45 + phase * 0.2
            blitSprite(p, this.art.arrow, ax, ay)
          }
          p.globalAlpha = 1
          break
        }
        case 'ballista': {
          blitSprite(p, this.art.ballista, x, y)
          // Crossbow painted on the turret: two limbs sweeping out and a bolt
          // riding the rail, bright while the tower is winding up.
          const wind = machine.cd > 0.25 ? 0.7 : 1
          p.globalAlpha = wind
          // Dark bow limbs sweeping out of the wooden turret, and a bright bolt
          // standing over it: the silhouette says "crossbow" at a glance.
          p.fillStyle = '#d6dee9'
          dotLine(p, x - 2, y + 1, x - 8, y - 2, 1)
          dotLine(p, x + 2, y + 1, x + 8, y - 2, 1)
          p.fillStyle = '#8b94a1'
          dotLine(p, x - 3, y + 2, x - 7, y, 1)
          dotLine(p, x + 3, y + 2, x + 7, y, 1)
          p.fillStyle = flash > 0.1 ? '#ffffff' : '#eaffff'
          fillDots(p, x - 0.5, y - 8, 2, 9)
          fillDots(p, x - 1.5, y - 10, 3, 2)
          p.fillStyle = '#8fd8f6'
          p.fillRect(x - 1, y - 8, 1, 1)
          p.globalAlpha = 1
          if (flash > 0.02) {
            p.globalAlpha = 0.25 + flash * 0.5
            p.fillStyle = '#9ff5ff'
            dotRing(p, x, y, 9 + (1 - flash) * 10, 9 + (1 - flash) * 10, 32)
            p.globalAlpha = 1
          }
          break
        }
      }
      this.drawMachineLevel(p, machine, x, y, now)
    }
  }

  /**
   * The build level is worn by the machine itself: Lv.2 gets a gold rim and one
   * gold pip, Lv.3 a pulsing cyan aura with a spark orbit and two pips. The
   * pips sit above the housing so two machines side by side stay readable.
   */
  private drawMachineLevel(
    p: CanvasRenderingContext2D,
    machine: Machine,
    x: number,
    y: number,
    now: number,
  ): void {
    if (machine.level < 2) return
    // `x`/`y` are dot coordinates here (the renderer's transform is in dots),
    // so the housing radius has to be converted before it is used as a ring.
    const rim = toDots(machine.r) + 2
    const steps = Math.max(28, Math.round(rim * 7))
    if (machine.level >= 3) {
      p.globalAlpha = 0.5 + Math.sin(now * 0.006 + machine.phase * 3) * 0.2
      p.fillStyle = '#5ee7ff'
      dotRing(p, x, y, rim, rim, steps)
      p.globalAlpha = 0.24
      dotRing(p, x, y, rim + 2, rim + 2, steps)
      for (let i = 0; i < 3; i++) {
        const a = now * 0.0035 + (i * Math.PI * 2) / 3 + machine.phase
        p.globalAlpha = 0.45 + Math.sin(now * 0.008 + i) * 0.3
        p.fillStyle = '#eaffff'
        p.fillRect(Math.round(x + Math.cos(a) * (rim + 1)), Math.round(y + Math.sin(a) * (rim + 1)), 1, 1)
      }
    } else {
      p.globalAlpha = 0.62
      p.fillStyle = '#ffd166'
      dotRing(p, x, y, rim, rim, steps)
    }
    p.globalAlpha = 1

    // level pips above the housing: one for Lv.2, two for Lv.3
    const pips = machine.level - 1
    p.fillStyle = machine.level >= 3 ? '#9ff5ff' : '#ffd166'
    for (let i = 0; i < pips; i++) {
      const px = x + (i - (pips - 1) / 2) * 6
      fillDots(p, px - 1, y - rim - 4, 2, 2)
    }
  }

  private drawMonsters(p: CanvasRenderingContext2D, world: World, now: number): void {
    for (const monster of world.monsters) {
      const art = this.art.monsters[monster.type]
      const x = snap(monster.x + monster.kx)
      const y = snap(monster.y + monster.ky)
      const frameRate = art.walkFps(monster.speed)
      const step = monster.stun > 0 ? 0 : Math.floor((now / 1000) * frameRate + monster.id * 0.37) % 2
      const sprite = monster.hitFlash > 0 ? art.flash[step] : art.frames[step]
      const bob = step === 1 ? -1 : 0

      // contact shadow
      p.fillStyle = 'rgba(0, 0, 0, 0.32)'
      const halfW = Math.max(3, Math.round(sprite.w / 3))
      fillDots(p, x - halfW, y + sprite.h / 2 - 1, halfW * 2, 2)

      if (monster.type === 'boss') {
        p.globalAlpha = 0.4 + Math.sin(now * 0.004) * 0.15
        p.fillStyle = '#c084ff'
        dotRing(p, x, y, 17 + Math.sin(now * 0.005) * 2, 12, 40)
        p.globalAlpha = 1
      }

      // The wizard's cast: a purple aura ring spreads under the pack while
      // the cyan inner ring snaps tight, so the buff is readable at a glance.
      if (monster.type === 'goblin_wizard') {
        const cast = monster.castAnim > 0 ? monster.castAnim / WIZARD_CAST_ANIM : 0
        if (cast > 0) {
          const t = 1 - cast
          const reach = (WIZARD_AURA_RADIUS / 2) * (0.3 + t * 0.8)
          p.globalAlpha = cast * 0.75
          p.fillStyle = '#a98bff'
          dotRing(p, x, y, reach, reach * 0.6, 44)
          p.fillStyle = '#5ee7ff'
          dotRing(p, x, y, reach * 0.55, reach * 0.34, 32)
          p.globalAlpha = 1
        }
      }

      blitSprite(p, sprite, x, y + bob)

      // Staff orb and visor glow go over the body, so the sprite behind them
      // cannot swallow the light.
      if (monster.type === 'goblin_wizard') {
        const pulse = 0.6 + Math.sin(now * 0.008 + monster.id) * 0.4
        p.globalAlpha = 0.45 + pulse * 0.45
        p.fillStyle = '#c9b4ff'
        dotDisc(p, x + 6, y - 3, 2.2)
        p.fillStyle = '#eaffff'
        p.fillRect(x + 6, y - 4, 1, 1)
        p.globalAlpha = 1
      }

      // Undead knight: the visor burns cyan between the hits.
      if (monster.type === 'undead_knight') {
        const glow = 0.55 + Math.sin(now * 0.01 + monster.id) * 0.35
        p.globalAlpha = glow
        p.fillStyle = '#9dffe8'
        p.fillRect(x - 4, y - 5, 2, 1)
        p.fillRect(x + 3, y - 5, 2, 1)
        p.globalAlpha = Math.min(1, glow + 0.35)
        p.fillStyle = '#e8fffb'
        p.fillRect(x - 4, y - 5, 1, 1)
        p.fillRect(x + 4, y - 5, 1, 1)
        p.globalAlpha = 1
      }

      if (monster.burnT > 0) {
        p.fillStyle = '#ffb347'
        for (let i = 0; i < 3; i++) {
          const a = now * 0.006 + i * 2.1 + monster.id
          p.fillRect(
            Math.round(x + Math.cos(a) * (sprite.w / 2)),
            Math.round(y - sprite.h / 4 + Math.sin(a) * 3),
            1,
            1,
          )
        }
      }

      // hp bar: 1 dot frame, 2 dot gauge
      const showBar = monster.type === 'boss' || monster.hp < monster.maxHp
      if (showBar) {
        const barW = monster.type === 'boss' ? 26 : Math.max(12, sprite.w - 4)
        const barX = x - Math.floor(barW / 2)
        const barY = y - Math.floor(sprite.h / 2) - 4
        p.fillStyle = '#070b16'
        p.fillRect(barX, barY, barW + 2, 4)
        p.fillStyle = monster.type === 'boss' ? '#c084ff' : '#5a2a33'
        p.fillRect(barX + 1, barY + 1, barW, 2)
        const filled = Math.max(0, Math.round((barW * monster.hp) / monster.maxHp))
        p.fillStyle =
          monster.type === 'boss' ? '#e0b4ff' : monster.hp / monster.maxHp > 0.4 ? '#ff6b7a' : '#ffd166'
        p.fillRect(barX + 1, barY + 1, filled, 2)
      }
    }
  }

  /**
   * Arrows are a shaft of dots with a bright head and a short after-image, so
   * a volley reads at a glance even over the busy grass. They are drawn after
   * the monsters and before the balls: a shot visibly crosses the pack.
   */
  private drawArrows(p: CanvasRenderingContext2D, world: World): void {
    for (const arrow of world.arrows) {
      const life = Math.max(0, Math.min(1, arrow.life / arrow.maxLife))
      const x = snap(arrow.x)
      const y = snap(arrow.y)
      const speed = Math.hypot(arrow.vx, arrow.vy) || 1
      const dx = arrow.vx / speed
      const dy = arrow.vy / speed
      const tailX = snap(arrow.x - dx * 14)
      const tailY = snap(arrow.y - dy * 14)

      p.globalAlpha = Math.min(1, 0.35 + life)
      for (let i = 0; i < arrow.trail.length; i++) {
        const point = arrow.trail[i]
        p.globalAlpha = (i / arrow.trail.length) * 0.5 * life
        p.fillStyle = '#9ff5ff'
        fillDots(p, snap(point.x), snap(point.y), 1, 1)
      }

      p.globalAlpha = Math.min(1, 0.45 + life * 0.55)
      // wooden shaft with a pale iron head, two dots thick so a volley reads
      p.fillStyle = '#c98d4a'
      dotLine(p, tailX, tailY, x, y, 2)
      p.fillStyle = '#eaffff'
      fillDots(p, x - 1, y - 1, 3, 3)
      // fletching flick: two dots either side of the tail
      p.fillStyle = '#8fd8f6'
      p.fillRect(Math.round(tailX - dy), Math.round(tailY + dx), 1, 1)
      p.fillRect(Math.round(tailX + dy), Math.round(tailY - dx), 1, 1)
      p.globalAlpha = 1
    }
  }

  /**
   * The pierce-on-kill slash: a white streak along the ball's heading with a
   * thinner cyan edge, fading out over a quarter of a second.
   */
  private drawSlashes(p: CanvasRenderingContext2D, world: World): void {
    for (const slash of world.slashes) {
      const t = Math.max(0, Math.min(1, slash.life / slash.maxLife))
      const half = (slash.len / 2) * (0.7 + t * 0.3)
      const cx = Math.cos(slash.angle)
      const cy = Math.sin(slash.angle)
      const nx = -cy
      const ny = cx
      const x0 = snap(slash.x - cx * half)
      const y0 = snap(slash.y - cy * half)
      const x1 = snap(slash.x + cx * half)
      const y1 = snap(slash.y + cy * half)

      p.globalAlpha = t
      p.fillStyle = slash.color
      dotLine(p, x0, y0, x1, y1, 2)
      p.globalAlpha = t * 0.55
      p.fillStyle = '#9ff5ff'
      dotLine(p, x0 + nx, y0 + ny, x1 + nx, y1 + ny, 1)
      p.fillStyle = '#ffffff'
      p.fillRect(Math.round(slash.x), Math.round(slash.y), 1, 1)
      p.globalAlpha = 1
    }
  }

  private drawBalls(p: CanvasRenderingContext2D, world: World, now: number): void {
    for (const ball of world.balls) {
      const skin = ballSkin({
        flaming: world.isFlaming(ball),
        chain: world.mods.chainLevel > 0,
        split: world.mods.splitLevel > 0,
      })
      const sprite = this.art.balls[skin]
      const x = snap(ball.x)
      const y = snap(ball.y)

      // pixel after-image: 2 x 2 dots tapering to 1, coloured by the element
      const piercing = ball.pierceT > 0
      const trailColor = piercing
        ? '#9ff5ff'
        : skin === 'fire'
          ? '#ffd166'
          : skin === 'split'
            ? '#a8ffb4'
            : skin === 'chain'
              ? '#9ad8ff'
              : '#e2ecf7'
      const sparkColor = skin === 'fire' ? '#fff3c0' : piercing ? '#eaffff' : '#ffffff'
      const trailAlpha = skin === 'fire' || piercing ? 0.75 : skin === 'steel' ? 0.3 : 0.55
      // A comet tail rather than loose dots: each step is a short dot line, so
      // the after-image stays continuous however fast the ball is travelling.
      let prev: { x: number; y: number } | null = null
      for (let i = 0; i < ball.trail.length; i++) {
        const point = ball.trail[i]
        const t = (i + 1) / ball.trail.length
        p.globalAlpha = t * trailAlpha
        p.fillStyle = trailColor
        const size = t > 0.6 ? 3 : 2
        if (prev) dotLine(p, snap(prev.x), snap(prev.y), snap(point.x), snap(point.y), size)
        else fillDots(p, snap(point.x) - 1, snap(point.y) - 1, size, size)
        prev = point
        // every third dot of a hot trail gets a bright core, so the ember
        // reads as sparks rather than a smeared line
        if (t > 0.35 && i % 3 === 0) {
          p.globalAlpha = t * 0.85
          p.fillStyle = sparkColor
          p.fillRect(snap(point.x), snap(point.y), 1, 1)
        }
      }
      p.globalAlpha = 1

      if (skin === 'fire') {
        p.globalAlpha = 0.3 + Math.sin(now * 0.01) * 0.1
        p.fillStyle = '#ff6a2a'
        dotDisc(p, x, y, 7)
        // flickering tongues around the core
        for (let i = 0; i < 4; i++) {
          const a = now * 0.006 + (i * Math.PI) / 2
          p.fillStyle = i % 2 === 0 ? '#ffd166' : '#ff8a3c'
          p.fillRect(Math.round(x + Math.cos(a) * 6), Math.round(y + Math.sin(a) * 5 - 1), 1, 1)
        }
        p.globalAlpha = 1
      }

      blitSprite(p, sprite, x, y)

      if (ball.pierceT > 0) {
        p.globalAlpha = 0.4 + Math.sin(now * 0.02) * 0.15
        p.fillStyle = '#9ff5ff'
        dotRing(p, x, y, 7, 6, 20)
        p.globalAlpha = 0.22
        p.fillStyle = '#eaffff'
        dotRing(p, x, y, 9, 8, 24)
        p.globalAlpha = 1
      }

      if (ball.ttl > 0) {
        p.fillStyle = '#a8e8ff'
        dotRing(p, x, y, 6 + (now % 400) / 160, 5, 18)
      }
    }
  }

  private drawFlippers(p: CanvasRenderingContext2D, world: World, now: number): void {
    for (const flipper of world.flippers) {
      this.drawFlipper(p, flipper, now)
    }
  }

  private drawFlipper(p: CanvasRenderingContext2D, flipper: Flipper, now: number): void {
    const angle = Math.round(flipper.angle / FLIPPER_STEP) * FLIPPER_STEP
    const px = snap(flipper.pivot.x)
    const py = snap(flipper.pivot.y)
    const length = toDots(flipper.length)
    const tipX = px + Math.cos(angle) * length
    const tipY = py + Math.sin(angle) * length
    // Physics capsule diameter is 15 board units → 7.5 dots; 7 keeps the art
    // on the hitbox without the extra dot reading as a fatter flipper.
    const thickness = 7
    const hot = Math.min(1, Math.abs(flipper.angularVelocity) / 18)
    const nx = Math.sin(angle)
    const ny = -Math.cos(angle)

    // dark base plate under the metal
    p.fillStyle = '#1c2129'
    dotLine(p, px, py, tipX, tipY, thickness + 3)

    // slate metal body, white-hot while it swings
    p.fillStyle = flipper.active ? blend('#c9d3e0', '#ffffff', hot * 0.5) : '#b9c3d1'
    dotLine(p, px, py, tipX, tipY, thickness)
    p.fillStyle = '#f4f8ff'
    dotLine(p, px + nx * 1.4, py + ny * 1.4, tipX + nx * 1.4, tipY + ny * 1.4, 2)

    // orange rubber on the striking face, like a real arcade paddle
    const rx = nx * (thickness / 2 - 0.4)
    const ry = ny * (thickness / 2 - 0.4)
    p.fillStyle = C.rubber
    dotLine(p, px + rx, py + ry, tipX + rx, tipY + ry, 3)
    p.fillStyle = flipper.active ? C.rubberLit : '#c9621f'
    dotLine(p, px + rx * 0.9, py + ry * 0.9, tipX + rx * 0.9, tipY + ry * 0.9, 1)

    // pivot hub
    p.fillStyle = '#20252c'
    dotDisc(p, px, py, 4)
    p.fillStyle = '#c3cbd6'
    dotDisc(p, px, py, 2)
    p.fillStyle = '#ffffff'
    p.fillRect(px - 1, py - 1, 1, 1)

    // tip cap
    p.fillStyle = '#eafcff'
    dotDisc(p, tipX, tipY, 2)

    if (flipper.active) {
      p.globalAlpha = 0.3 + Math.sin(now * 0.02) * 0.15
      p.fillStyle = '#ffffff'
      dotLine(p, px + rx, py + ry, tipX + rx, tipY + ry, 1)
      p.globalAlpha = 1
    }
  }

  private drawShockwaves(p: CanvasRenderingContext2D, world: World): void {
    for (const wave of world.shockwaves) {
      const life = Math.max(0, wave.life / wave.maxLife)
      const t = 1 - life
      const r = wave.r0 + (wave.r1 - wave.r0) * t
      const ry = wave.r1 > 40 ? r * 0.62 : r
      p.globalAlpha = life * 0.85
      p.fillStyle = wave.color
      dotRing(p, snap(wave.x), snap(wave.y), r, ry, Math.max(24, Math.round(r * 8)))
    }
    p.globalAlpha = 1
  }

  private drawArcs(p: CanvasRenderingContext2D, world: World): void {
    for (const arc of world.arcs) {
      const life = Math.max(0, arc.life / arc.maxLife)
      const x0 = snap(arc.x1)
      const y0 = snap(arc.y1)
      const x1 = snap(arc.x2)
      const y1 = snap(arc.y2)
      const dx = x1 - x0
      const dy = y1 - y0
      const dist = Math.hypot(dx, dy) || 1
      const nx = -dy / dist
      const ny = dx / dist
      p.globalAlpha = (0.35 + life * 0.65) * 0.3
      p.fillStyle = arc.color
      dotLine(p, x0, y0, x1, y1, 4)
      p.globalAlpha = 0.35 + life * 0.65
      p.fillStyle = arc.color
      let prevX = x0
      let prevY = y0
      const segments = 4
      for (let i = 1; i <= segments; i++) {
        const t = i / segments
        const jitter = i === segments ? 0 : (i % 2 === 0 ? 2 : -2)
        const nextX = x0 + dx * t + nx * jitter
        const nextY = y0 + dy * t + ny * jitter
        dotLine(p, prevX, prevY, nextX, nextY, 2)
        prevX = nextX
        prevY = nextY
      }
      p.fillStyle = '#ffffff'
      dotLine(p, x0, y0, x1, y1, 1)
      p.globalAlpha = 1
    }
  }

  private drawParticles(p: CanvasRenderingContext2D, world: World): void {
    for (const particle of world.particles) {
      const t = Math.max(0, particle.life / particle.maxLife)
      p.globalAlpha = Math.min(1, t * 1.2)
      p.fillStyle = particle.color
      const size = particle.size >= 2.5 ? 3 : 2
      fillDots(p, snap(particle.x), snap(particle.y), size, size)
    }
    p.globalAlpha = 1
  }

  private drawPopups(p: CanvasRenderingContext2D, world: World): void {
    p.textAlign = 'center'
    for (const popup of world.popups) {
      const t = Math.max(0, popup.life / popup.maxLife)
      const size = Math.max(5, Math.round(popup.size / 2))
      p.globalAlpha = Math.min(1, t * 1.4)
      p.font = `${size}px "Galmuri11", "DungGeunMo", monospace`
      const x = snap(popup.x)
      const y = snap(popup.y)
      p.fillStyle = 'rgba(4, 6, 14, 0.85)'
      p.fillText(popup.text, x + 1, y + 1)
      p.fillStyle = popup.color
      p.fillText(popup.text, x, y)
    }
    p.globalAlpha = 1
    p.textAlign = 'left'
  }

  private drawEdgeShade(p: CanvasRenderingContext2D): void {
    p.fillStyle = 'rgba(16, 22, 30, 0.16)'
    p.fillRect(0, 0, DOT_W, 3)
    p.fillRect(0, DOT_H - 3, DOT_W, 3)
    p.fillRect(0, 0, 3, DOT_H)
    p.fillRect(DOT_W - 3, 0, 3, DOT_H)
    p.fillStyle = 'rgba(16, 22, 30, 0.1)'
    p.fillRect(3, 3, DOT_W - 6, 1)
    p.fillRect(3, DOT_H - 4, DOT_W - 6, 1)
  }

  private drawTitleShade(p: CanvasRenderingContext2D, now: number): void {
    p.globalAlpha = 0.32 + Math.sin(now * 0.002) * 0.04
    p.fillStyle = '#060a18'
    p.fillRect(0, 0, DOT_W, DOT_H)
    p.globalAlpha = 1
    p.fillStyle = 'rgba(6, 10, 24, 0.35)'
    for (let y = 0; y < DOT_H; y += 4) p.fillRect(0, y, DOT_W, 2)
  }

  /**
   * "WAVE N CLEAR!" for the one-second victory beat: the pack is gone, the
   * balls are still flying, and the bar underneath drains until the draft opens.
   */
  private drawClearBanner(p: CanvasRenderingContext2D, game: Game, now: number): void {
    const left = Math.max(0, Math.min(1, game.clearDelay / WAVE_CLEAR_DELAY))
    const pulse = 0.88 + Math.sin(now * 0.012) * 0.12
    const cx = Math.round(DOT_W / 2)
    const cy = 186
    const w = 168
    const repair = game.bossClearRepair
    // The boss-clear repair line gets its own row under the victory bar.
    const h = repair > 0 ? 40 : 22
    const x0 = cx - Math.round(w / 2)
    const y0 = cy - 15
    const text = `WAVE ${game.wave} CLEAR!`

    // dark pixel plate so the banner reads over the busy field
    p.fillStyle = 'rgba(4, 6, 14, 0.84)'
    p.fillRect(x0, y0, w, h)
    p.fillStyle = 'rgba(94, 231, 255, 0.55)'
    p.fillRect(x0, y0, w, 1)
    p.fillRect(x0, y0 + h - 1, w, 1)
    p.fillRect(x0, y0, 1, h)
    p.fillRect(x0 + w - 1, y0, 1, h)

    p.textAlign = 'center'
    p.font = '13px "Galmuri11", "DungGeunMo", monospace'
    p.globalAlpha = pulse
    p.fillStyle = '#05070f'
    p.fillText(text, cx + 1, cy + 1)
    p.fillStyle = '#ffe9a8'
    p.fillText(text, cx, cy)

    // the victory beat itself, draining until the draft opens
    const barW = 128
    const barX = cx - Math.round(barW / 2)
    p.globalAlpha = 1
    p.fillStyle = '#0b1220'
    p.fillRect(barX, cy + 4, barW, 3)
    p.fillStyle = '#5ee7ff'
    p.fillRect(barX, cy + 4, Math.max(1, Math.round(barW * left)), 3)

    // boss wave only: the gate the pack was hitting gets patched up
    if (repair > 0) {
      p.font = '8px "Galmuri11", "DungGeunMo", monospace'
      p.fillStyle = 'rgba(5, 7, 15, 0.9)'
      p.fillText(`+${repair} 성문 회복`, cx + 1, cy + 22)
      p.fillStyle = '#8dff9a'
      p.fillText(`+${repair} 성문 회복`, cx, cy + 21)
    }
    p.textAlign = 'left'
  }

  private drawHitstop(p: CanvasRenderingContext2D): void {
    p.globalAlpha = 0.08
    p.fillStyle = '#ffffff'
    p.fillRect(0, 0, DOT_W, DOT_H)
    p.globalAlpha = 1
  }

  /** Idle demo flippers for the title screen. */
  drawIdleDemo(world: World, now: number): void {
    const phase = Math.sin(now * 0.0016)
    world.flippers[0].active = phase > 0.35
    world.flippers[1].active = phase < -0.35
    world.flippers[0].update(1 / 60)
    world.flippers[1].update(1 / 60)
  }
}

/** Resets the dot context to an identity transform (used every frame). */
function createTransform(p: CanvasRenderingContext2D): void {
  p.setTransform(1, 0, 0, 1, 0, 0)
}

/** Re-exported so geometry constants stay in one place for the renderer. */
export const BOARD = { W, H, PLAY, FLIPPER_LEFT, FLIPPER_RIGHT, GATE, LANE }
