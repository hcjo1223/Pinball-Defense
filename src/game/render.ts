import {
  FLIPPER_LEFT,
  FLIPPER_RIGHT,
  GATE,
  GUIDES,
  H,
  PATH_INFO,
  PLAY,
  SPAWN,
  W,
} from './constants'
import type { Flipper } from './flipper'
import type { Game } from './game'
import type { World } from './world'

const C = {
  bg0: '#0a0f22',
  bg1: '#131a38',
  bg2: '#070a16',
  rail: '#3ad4ff',
  railDim: 'rgba(58, 212, 255, 0.22)',
  stone: '#2b3a63',
  stoneLit: '#5b7bb8',
  ink: '#e9f3ff',
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ar = (pa >> 16) & 255
  const ag = (pa >> 8) & 255
  const ab = pa & 255
  const br = (pb >> 16) & 255
  const bg = (pb >> 8) & 255
  const bb = pb & 255
  const r = Math.round(ar + (br - ar) * t)
  const g = Math.round(ag + (bg - ag) * t)
  const bl = Math.round(ab + (bb - ab) * t)
  return `rgb(${r}, ${g}, ${bl})`
}

/**
 * Canvas renderer. Everything is drawn in the 450x800 logical space; the
 * backing store is scaled for the device pixel ratio by `resize()`.
 */
export class Renderer {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private scale = 1
  private bg: HTMLCanvasElement | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas context is not available')
    this.ctx = ctx
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const scale = Math.max(0.5, (cssWidth / W) * Math.min(dpr, 2.5))
    this.scale = scale
    this.canvas.width = Math.round(W * scale)
    this.canvas.height = Math.round(H * scale)
    this.canvas.style.width = `${cssWidth}px`
    this.canvas.style.height = `${cssHeight}px`
    this.buildBackground()
  }

  private buildBackground(): void {
    const c = document.createElement('canvas')
    c.width = Math.round(W * this.scale)
    c.height = Math.round(H * this.scale)
    const g = c.getContext('2d')
    if (!g) return
    g.scale(this.scale, this.scale)
    this.paintBoard(g)
    this.bg = c
  }

  private paintBoard(g: CanvasRenderingContext2D): void {
    const grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, C.bg1)
    grad.addColorStop(0.45, C.bg0)
    grad.addColorStop(1, C.bg2)
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)

    const glow = g.createRadialGradient(W / 2, H * 0.42, 20, W / 2, H * 0.42, H * 0.55)
    glow.addColorStop(0, 'rgba(84, 120, 255, 0.18)')
    glow.addColorStop(1, 'rgba(84, 120, 255, 0)')
    g.fillStyle = glow
    g.fillRect(0, 0, W, H)

    // faint grid
    g.strokeStyle = 'rgba(120, 170, 255, 0.055)'
    g.lineWidth = 1
    for (let x = PLAY.left; x <= PLAY.right; x += 30) {
      g.beginPath()
      g.moveTo(x, PLAY.top)
      g.lineTo(x, H)
      g.stroke()
    }
    for (let y = PLAY.top; y <= H; y += 30) {
      g.beginPath()
      g.moveTo(PLAY.left, y)
      g.lineTo(PLAY.right, y)
      g.stroke()
    }

    // monster walkways
    g.setLineDash([5, 9])
    g.lineWidth = 2
    for (const path of PATH_INFO) {
      g.strokeStyle = 'rgba(150, 170, 255, 0.1)'
      g.beginPath()
      g.moveTo(path.points[0].x, path.points[0].y)
      for (let i = 1; i < path.points.length; i++) g.lineTo(path.points[i].x, path.points[i].y)
      g.stroke()
    }
    g.setLineDash([])

    // playfield border
    g.strokeStyle = C.railDim
    g.lineWidth = 3
    roundRect(g, PLAY.left - 2, PLAY.top - 2, PLAY.right - PLAY.left + 4, H - PLAY.top + 2, 16)
    g.stroke()

    // angled lower guide rails
    for (const guide of GUIDES) {
      g.strokeStyle = 'rgba(58, 212, 255, 0.55)'
      g.lineWidth = 9
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(guide.ax, guide.ay)
      g.lineTo(guide.bx, guide.by)
      g.stroke()
      g.strokeStyle = 'rgba(180, 240, 255, 0.5)'
      g.lineWidth = 2.5
      g.beginPath()
      g.moveTo(guide.ax, guide.ay)
      g.lineTo(guide.bx, guide.by)
      g.stroke()
    }

    // corner brackets
    g.strokeStyle = 'rgba(58, 212, 255, 0.5)'
    g.lineWidth = 2
    const brackets: [number, number, number, number][] = [
      [PLAY.left + 8, PLAY.top + 8, 1, 1],
      [PLAY.right - 8, PLAY.top + 8, -1, 1],
      [PLAY.left + 8, H - 8, 1, -1],
      [PLAY.right - 8, H - 8, -1, -1],
    ]
    for (const [x, y, sx, sy] of brackets) {
      g.beginPath()
      g.moveTo(x, y + sy * 20)
      g.lineTo(x, y)
      g.lineTo(x + sx * 20, y)
      g.stroke()
    }
  }

  draw(game: Game, now: number): void {
    const ctx = this.ctx
    const world = game.world
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0)
    ctx.clearRect(0, 0, W, H)

    const shake = world.shake
    ctx.save()
    if (shake > 0.15) {
      ctx.translate(
        Math.sin(now * 0.06) * shake * 0.45,
        Math.cos(now * 0.051) * shake * 0.35,
      )
    }

    if (this.bg) ctx.drawImage(this.bg, 0, 0, W, H)
    else this.paintBoard(ctx)

    this.drawPortal(ctx, world, now)
    this.drawMachines(ctx, world, now)
    this.drawGate(ctx, world, now)
    this.drawMonsters(ctx, world, now)
    this.drawBalls(ctx, world, now)
    this.drawFlippers(ctx, world, now)
    this.drawArcs(ctx, world)
    this.drawParticles(ctx, world)
    this.drawPopups(ctx, world)

    ctx.restore()

    if (game.phase === 'title') this.drawTitleVignette(ctx, now)
    this.drawVignette(ctx)
  }

  // ------------------------------------------------------------------ pieces

  private drawPortal(
    ctx: CanvasRenderingContext2D,
    world: World,
    now: number,
  ): void {
    const pulse = 0.7 + Math.sin(now * 0.003) * 0.3
    ctx.save()
    ctx.translate(SPAWN.x, SPAWN.y - 12)
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 80)
    grad.addColorStop(0, `rgba(255, 94, 168, ${0.32 * pulse})`)
    grad.addColorStop(0.55, `rgba(139, 107, 255, ${0.16 * pulse})`)
    grad.addColorStop(1, 'rgba(139, 107, 255, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.ellipse(0, 0, 80, 46, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = `rgba(255, 94, 168, ${0.55 * pulse})`
    ctx.lineWidth = 2
    for (let i = 0; i < 3; i++) {
      const r = 20 + i * 12 + Math.sin(now * 0.004 + i) * 3
      ctx.beginPath()
      ctx.ellipse(0, 0, r, r * 0.52, 0, 0, Math.PI * 2)
      ctx.stroke()
    }

    ctx.fillStyle = 'rgba(255, 190, 225, 0.85)'
    ctx.font = '700 9px "Pretendard", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('SPAWN', 0, -34)

    // active spawns still queued this wave
    if (world.wave > 0 && world.spawnQueue.length > 0) {
      ctx.fillStyle = 'rgba(255, 160, 210, 0.75)'
      ctx.font = '700 8px "Pretendard", system-ui, sans-serif'
      ctx.fillText(`+${world.spawnQueue.length}`, 0, 12)
    }
    ctx.restore()
  }

  private drawMachines(ctx: CanvasRenderingContext2D, world: World, now: number): void {
    for (const machine of world.machines) {
      const flash = machine.flash
      ctx.save()
      ctx.translate(machine.x, machine.y)
      switch (machine.type) {
        case 'bumper': {
          const r = machine.r
          const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.9)
          glow.addColorStop(0, `rgba(94, 231, 255, ${0.22 + flash * 0.5})`)
          glow.addColorStop(1, 'rgba(94, 231, 255, 0)')
          ctx.fillStyle = glow
          ctx.beginPath()
          ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2)
          ctx.fill()

          ctx.beginPath()
          ctx.arc(0, 0, r, 0, Math.PI * 2)
          const body = ctx.createRadialGradient(-r * 0.3, -r * 0.4, 2, 0, 0, r)
          body.addColorStop(0, '#d8fbff')
          body.addColorStop(0.45, mix('#4fc9ef', '#ffffff', flash))
          body.addColorStop(1, '#1b4f78')
          ctx.fillStyle = body
          ctx.fill()
          ctx.lineWidth = 2
          ctx.strokeStyle = `rgba(200, 250, 255, ${0.5 + flash * 0.5})`
          ctx.stroke()

          ctx.beginPath()
          ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + flash * 0.6})`
          ctx.fill()
          break
        }
        case 'coil': {
          const r = machine.r
          ctx.rotate(now * 0.0009 + machine.phase)
          ctx.beginPath()
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2
            const x = Math.cos(a) * r
            const y = Math.sin(a) * r
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.closePath()
          ctx.fillStyle = `rgba(70, 110, 220, ${0.5 + flash * 0.4})`
          ctx.fill()
          ctx.strokeStyle = flash > 0.05 ? '#ffffff' : '#9ad8ff'
          ctx.lineWidth = 2
          ctx.stroke()

          ctx.beginPath()
          ctx.moveTo(-5, -7)
          ctx.lineTo(3, -1)
          ctx.lineTo(-3, 1)
          ctx.lineTo(5, 8)
          ctx.strokeStyle = '#dff4ff'
          ctx.lineWidth = 2.4
          ctx.stroke()
          break
        }
        case 'furnace': {
          const r = machine.r
          const pulse = 0.6 + Math.sin(now * 0.006 + machine.phase) * 0.4
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2)
          glow.addColorStop(0, `rgba(255, 140, 60, ${0.3 + flash * 0.4})`)
          glow.addColorStop(1, 'rgba(255, 140, 60, 0)')
          ctx.fillStyle = glow
          ctx.beginPath()
          ctx.arc(0, 0, r * 2, 0, Math.PI * 2)
          ctx.fill()

          roundRect(ctx, -r * 0.8, -r * 0.8, r * 1.6, r * 1.6, 6)
          ctx.fillStyle = '#3a2130'
          ctx.fill()
          ctx.strokeStyle = `rgba(255, 150, 80, ${0.5 + pulse * 0.4})`
          ctx.lineWidth = 2
          ctx.stroke()

          ctx.beginPath()
          ctx.moveTo(0, r * 0.5)
          ctx.quadraticCurveTo(-r * 0.55, 0, 0, -r * 0.65)
          ctx.quadraticCurveTo(r * 0.55, 0, 0, r * 0.5)
          ctx.fillStyle = `rgba(255, ${150 + Math.round(pulse * 60)}, 60, 0.9)`
          ctx.fill()
          break
        }
        case 'accelerator': {
          const r = machine.r
          roundRect(ctx, -r, -r * 0.62, r * 2, r * 1.24, 6)
          ctx.fillStyle = `rgba(40, 90, 150, ${0.55 + flash * 0.4})`
          ctx.fill()
          ctx.strokeStyle = flash > 0.05 ? '#ffffff' : 'rgba(94, 231, 255, 0.7)'
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.strokeStyle = 'rgba(220, 250, 255, 0.9)'
          ctx.lineWidth = 2.4
          for (let i = -1; i <= 1; i++) {
            ctx.beginPath()
            ctx.moveTo(i * 7 - 3, -r * 0.42)
            ctx.lineTo(i * 7 + 2, 0)
            ctx.lineTo(i * 7 - 3, r * 0.42)
            ctx.stroke()
          }
          break
        }
      }
      ctx.restore()
    }
  }

  private drawGate(ctx: CanvasRenderingContext2D, world: World, now: number): void {
    const ratio = Math.max(0, world.gate.hp / world.gate.maxHp)
    const shakeT = world.gate.flash
    const cx = GATE.cx
    const top = GATE.top
    const halfW = GATE.halfW
    const baseY = GATE.bottom

    ctx.save()
    ctx.translate(cx + (shakeT > 0 ? Math.sin(now * 0.3) * shakeT * 2.5 : 0), 0)

    // gate light
    const glow = ctx.createRadialGradient(0, top + 24, 4, 0, top + 24, 110)
    const tone = ratio > 0.5 ? '94, 231, 255' : ratio > 0.25 ? '255, 179, 71' : '255, 94, 94'
    glow.addColorStop(0, `rgba(${tone}, ${0.22 + shakeT * 0.25})`)
    glow.addColorStop(1, `rgba(${tone}, 0)`)
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.ellipse(0, top + 20, 110, 62, 0, 0, Math.PI * 2)
    ctx.fill()

    // arch
    ctx.beginPath()
    ctx.moveTo(-halfW, baseY)
    ctx.lineTo(-halfW, top + 22)
    ctx.quadraticCurveTo(-halfW, top, 0, top)
    ctx.quadraticCurveTo(halfW, top, halfW, top + 22)
    ctx.lineTo(halfW, baseY)
    ctx.closePath()
    const stone = ctx.createLinearGradient(0, top, 0, baseY)
    stone.addColorStop(0, mix('#4b5f8f', '#8a5566', 1 - ratio))
    stone.addColorStop(1, '#1b2237')
    ctx.fillStyle = stone
    ctx.fill()
    ctx.strokeStyle = `rgba(${tone}, ${0.7 + shakeT * 0.3})`
    ctx.lineWidth = 3
    ctx.stroke()

    // arch stones
    ctx.strokeStyle = 'rgba(10, 14, 28, 0.55)'
    ctx.lineWidth = 1.6
    for (let i = 1; i < 4; i++) {
      const y = top + 12 + i * 13
      ctx.beginPath()
      ctx.moveTo(-halfW + 3, y)
      ctx.lineTo(halfW - 3, y)
      ctx.stroke()
    }
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath()
      ctx.moveTo(i * 20, top + 8)
      ctx.lineTo(i * 20, baseY - 4)
      ctx.stroke()
    }

    // portcullis
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(-halfW + 8, baseY)
    ctx.lineTo(-halfW + 8, top + 30)
    ctx.quadraticCurveTo(-halfW + 8, top + 14, 0, top + 14)
    ctx.quadraticCurveTo(halfW - 8, top + 14, halfW - 8, top + 30)
    ctx.lineTo(halfW - 8, baseY)
    ctx.closePath()
    ctx.clip()
    ctx.fillStyle = 'rgba(5, 8, 18, 0.75)'
    ctx.fillRect(-halfW, top, halfW * 2, baseY - top)
    ctx.globalAlpha = 0.4 + Math.sin(now * 0.004) * 0.12
    ctx.strokeStyle = `rgba(${tone}, 0.8)`
    ctx.lineWidth = 2
    for (let x = -halfW + 12; x < halfW - 6; x += 11) {
      ctx.beginPath()
      ctx.moveTo(x, top + 20)
      ctx.lineTo(x, baseY)
      ctx.stroke()
    }
    for (let y = top + 30; y < baseY; y += 12) {
      ctx.beginPath()
      ctx.moveTo(-halfW + 8, y)
      ctx.lineTo(halfW - 8, y)
      ctx.stroke()
    }
    ctx.restore()

    // crest on the gate, clear of the drain gap
    ctx.beginPath()
    ctx.moveTo(0, baseY - 30)
    ctx.lineTo(8, baseY - 26)
    ctx.lineTo(6.5, baseY - 15)
    ctx.lineTo(0, baseY - 10)
    ctx.lineTo(-6.5, baseY - 15)
    ctx.lineTo(-8, baseY - 26)
    ctx.closePath()
    ctx.fillStyle = `rgba(${tone}, 0.9)`
    ctx.fill()
    ctx.strokeStyle = 'rgba(6, 10, 20, 0.6)'
    ctx.lineWidth = 1
    ctx.stroke()

    // torches either side of the arch
    for (const dir of [-1, 1]) {
      const tx = dir * (halfW + 9)
      const ty = top + 12
      const flick = 0.72 + Math.sin(now * 0.017 + dir * 2) * 0.28
      const torch = ctx.createRadialGradient(tx, ty, 1, tx, ty, 24)
      torch.addColorStop(0, `rgba(255, 178, 88, ${0.5 * flick})`)
      torch.addColorStop(1, 'rgba(255, 120, 40, 0)')
      ctx.fillStyle = torch
      ctx.beginPath()
      ctx.arc(tx, ty, 24, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#2a1a24'
      ctx.fillRect(tx - 2, ty + 6, 4, 12)
      ctx.fillStyle = `rgba(255, 214, 140, ${0.6 + flick * 0.4})`
      ctx.beginPath()
      ctx.ellipse(tx, ty, 3, 5 + flick * 2.5, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()
  }

  private drawMonsters(ctx: CanvasRenderingContext2D, world: World, now: number): void {
    for (const monster of world.monsters) {
      const x = monster.x + monster.kx
      const y = monster.y + monster.ky
      const r = monster.r
      const bob = Math.sin(monster.wobble) * (monster.type === 'scout' ? 2.2 : 1.3)
      ctx.save()
      ctx.translate(x, y + bob)

      // shadow
      ctx.beginPath()
      ctx.ellipse(0, r * 0.95, r * 0.85, r * 0.32, 0, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
      ctx.fill()

      const color =
        monster.type === 'goblin'
          ? '#8dff9a'
          : monster.type === 'scout'
            ? '#ffd166'
            : monster.type === 'orc'
              ? '#ff8a5b'
              : '#c084ff'

      if (monster.type === 'boss') {
        const aura = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.1)
        aura.addColorStop(0, 'rgba(192, 132, 255, 0.35)')
        aura.addColorStop(1, 'rgba(192, 132, 255, 0)')
        ctx.fillStyle = aura
        ctx.beginPath()
        ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2)
        ctx.fill()
      }

      // body
      ctx.beginPath()
      if (monster.type === 'scout') {
        ctx.moveTo(0, -r)
        ctx.lineTo(r * 0.9, 0)
        ctx.lineTo(0, r)
        ctx.lineTo(-r * 0.9, 0)
        ctx.closePath()
      } else {
        ctx.arc(0, 0, r, 0, Math.PI * 2)
      }
      const body = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.2, 0, 0, r)
      body.addColorStop(0, mix(color, '#ffffff', 0.45))
      body.addColorStop(1, mix(color, '#1a1030', 0.55))
      ctx.fillStyle = monster.hitFlash > 0 ? '#ffffff' : body
      ctx.fill()
      ctx.strokeStyle = 'rgba(8, 10, 20, 0.6)'
      ctx.lineWidth = 1.6
      ctx.stroke()

      // horns / crown
      ctx.fillStyle = mix(color, '#0a0f1e', 0.35)
      if (monster.type === 'boss') {
        ctx.beginPath()
        for (let i = -1; i <= 1; i++) {
          ctx.moveTo(i * 11 - 5, -r * 0.7)
          ctx.lineTo(i * 11, -r * 1.45)
          ctx.lineTo(i * 11 + 5, -r * 0.7)
        }
        ctx.fill()
      } else {
        ctx.beginPath()
        ctx.moveTo(-r * 0.55, -r * 0.8)
        ctx.lineTo(-r * 0.95, -r * 1.35)
        ctx.lineTo(-r * 0.15, -r * 0.95)
        ctx.moveTo(r * 0.55, -r * 0.8)
        ctx.lineTo(r * 0.95, -r * 1.35)
        ctx.lineTo(r * 0.15, -r * 0.95)
        ctx.fill()
      }

      // eyes
      const eyeY = -r * 0.12
      const eyeR = Math.max(1.6, r * 0.16)
      ctx.fillStyle = '#0a0f1e'
      ctx.beginPath()
      ctx.arc(-r * 0.32, eyeY, eyeR, 0, Math.PI * 2)
      ctx.arc(r * 0.32, eyeY, eyeR, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ff5e7a'
      ctx.beginPath()
      ctx.arc(-r * 0.32, eyeY, eyeR * 0.45, 0, Math.PI * 2)
      ctx.arc(r * 0.32, eyeY, eyeR * 0.45, 0, Math.PI * 2)
      ctx.fill()

      // orc tusks
      if (monster.type === 'orc' || monster.type === 'boss') {
        ctx.fillStyle = '#f4f0e2'
        ctx.beginPath()
        ctx.moveTo(-r * 0.3, r * 0.34)
        ctx.lineTo(-r * 0.16, r * 0.72)
        ctx.lineTo(-r * 0.04, r * 0.36)
        ctx.moveTo(r * 0.3, r * 0.34)
        ctx.lineTo(r * 0.16, r * 0.72)
        ctx.lineTo(r * 0.04, r * 0.36)
        ctx.fill()
      }

      // fire ticks
      if (monster.burnT > 0) {
        ctx.globalAlpha = 0.7
        ctx.fillStyle = '#ffb347'
        for (let i = 0; i < 3; i++) {
          const a = now * 0.008 + i * 2.1 + monster.id
          ctx.beginPath()
          ctx.arc(Math.cos(a) * r * 0.8, -r * 0.6 + Math.sin(a) * 4, 2.2, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      }

      ctx.restore()

      // hp bar (skipped while at full health for small fry)
      if (monster.hp < monster.maxHp || monster.type === 'boss') {
        const w = Math.max(20, r * 2.3)
        const y0 = y - r - 10
        ctx.fillStyle = 'rgba(8, 12, 26, 0.8)'
        roundRect(ctx, x - w / 2, y0, w, 4.4, 2.2)
        ctx.fill()
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'
        ctx.lineWidth = 0.8
        ctx.stroke()
        ctx.fillStyle =
          monster.type === 'boss' ? '#c084ff' : monster.hp / monster.maxHp > 0.4 ? '#ff6b7a' : '#ffd166'
        roundRect(ctx, x - w / 2, y0, Math.max(0, (w * monster.hp) / monster.maxHp), 4.4, 2.2)
        ctx.fill()
      }
    }
  }

  private drawBalls(ctx: CanvasRenderingContext2D, world: World, now: number): void {
    for (const ball of world.balls) {
      const glowing = world.isFlaming(ball)

      for (let i = 0; i < ball.trail.length; i++) {
        const p = ball.trail[i]
        const a = (i / ball.trail.length) * 0.32
        ctx.beginPath()
        ctx.arc(p.x, p.y, ball.r * (0.35 + (i / ball.trail.length) * 0.65), 0, Math.PI * 2)
        ctx.fillStyle = glowing ? `rgba(255, 160, 70, ${a})` : `rgba(120, 226, 255, ${a})`
        ctx.fill()
      }

      if (glowing) {
        const aura = ctx.createRadialGradient(ball.x, ball.y, ball.r * 0.3, ball.x, ball.y, ball.r * 3)
        aura.addColorStop(0, 'rgba(255, 170, 80, 0.45)')
        aura.addColorStop(1, 'rgba(255, 120, 40, 0)')
        ctx.fillStyle = aura
        ctx.beginPath()
        ctx.arc(ball.x, ball.y, ball.r * 3, 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.beginPath()
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2)
      const grad = ctx.createRadialGradient(
        ball.x - ball.r * 0.35,
        ball.y - ball.r * 0.4,
        ball.r * 0.15,
        ball.x,
        ball.y,
        ball.r,
      )
      grad.addColorStop(0, '#ffffff')
      grad.addColorStop(0.5, glowing ? '#ffd9a0' : '#d8f6ff')
      grad.addColorStop(1, glowing ? '#e2601a' : '#3aa9d6')
      ctx.fillStyle = grad
      ctx.fill()

      // highlight + spin marker
      ctx.beginPath()
      ctx.arc(ball.x - ball.r * 0.3, ball.y - ball.r * 0.35, ball.r * 0.32, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(
        ball.x + Math.cos(ball.spin) * ball.r * 0.45,
        ball.y + Math.sin(ball.spin) * ball.r * 0.45,
        ball.r * 0.2,
        0,
        Math.PI * 2,
      )
      ctx.fillStyle = 'rgba(20, 40, 60, 0.35)'
      ctx.fill()

      if (ball.ttl > 0) {
        ctx.beginPath()
        ctx.arc(ball.x, ball.y, ball.r + 5 + Math.sin(now * 0.01) * 1.5, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
        ctx.lineWidth = 1
        ctx.stroke()
      }
    }
  }

  private drawFlippers(ctx: CanvasRenderingContext2D, world: World, now: number): void {
    for (const flipper of world.flippers) {
      this.drawFlipper(ctx, flipper, now)
    }
  }

  private drawFlipper(
    ctx: CanvasRenderingContext2D,
    flipper: Flipper,
    now: number,
  ): void {
    const pivot = flipper.pivot
    const tip = flipper.tip
    const thickness = flipper.config.thickness
    const hot = Math.min(1, Math.abs(flipper.angularVelocity) / 18)

    ctx.save()
    ctx.lineCap = 'round'

    // glow
    ctx.strokeStyle = `rgba(94, 231, 255, ${0.18 + hot * 0.4})`
    ctx.lineWidth = thickness + 10 + hot * 6
    ctx.beginPath()
    ctx.moveTo(pivot.x, pivot.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.stroke()

    // body
    const grad = ctx.createLinearGradient(pivot.x, pivot.y, tip.x, tip.y)
    grad.addColorStop(0, '#7fd0ff')
    grad.addColorStop(0.45, mix('#2f8fd6', '#ffffff', hot * 0.55))
    grad.addColorStop(1, '#eafcff')
    ctx.strokeStyle = grad
    ctx.lineWidth = thickness
    ctx.beginPath()
    ctx.moveTo(pivot.x, pivot.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.stroke()

    // tip cap
    ctx.beginPath()
    ctx.arc(tip.x, tip.y, thickness / 2, 0, Math.PI * 2)
    ctx.fillStyle = '#eafcff'
    ctx.fill()

    // pivot hub
    ctx.beginPath()
    ctx.arc(pivot.x, pivot.y, 6.5, 0, Math.PI * 2)
    ctx.fillStyle = '#0d1730'
    ctx.fill()
    ctx.strokeStyle = 'rgba(120, 210, 255, 0.8)'
    ctx.lineWidth = 1.6
    ctx.stroke()

    // hinge bolts
    ctx.fillStyle = 'rgba(160, 230, 255, 0.5)'
    for (let i = 0; i < 3; i++) {
      const t = 0.25 + i * 0.25
      ctx.beginPath()
      ctx.arc(
        pivot.x + (tip.x - pivot.x) * t,
        pivot.y + (tip.y - pivot.y) * t,
        1.6,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }

    // ready glow line on the pressed side
    if (flipper.active) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + Math.sin(now * 0.02) * 0.15})`
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(pivot.x - thickness * 0.2, pivot.y - thickness * 0.5)
      ctx.lineTo(tip.x, tip.y - thickness * 0.5)
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawArcs(ctx: CanvasRenderingContext2D, world: World): void {
    for (const arc of world.arcs) {
      const t = arc.life / arc.maxLife
      ctx.save()
      ctx.globalAlpha = Math.max(0, t)
      ctx.strokeStyle = arc.color
      ctx.lineWidth = 2.2
      ctx.shadowColor = arc.color
      ctx.shadowBlur = 12
      ctx.beginPath()
      ctx.moveTo(arc.x1, arc.y1)
      const midX = (arc.x1 + arc.x2) / 2
      const midY = (arc.y1 + arc.y2) / 2
      const dx = arc.x2 - arc.x1
      const dy = arc.y2 - arc.y1
      const dist = Math.hypot(dx, dy) || 1
      const nx = -dy / dist
      const ny = dx / dist
      const wobble = 10
      ctx.quadraticCurveTo(midX + nx * wobble, midY + ny * wobble, arc.x2, arc.y2)
     // second zig-zag pass
      ctx.stroke()
      ctx.globalAlpha = Math.max(0, t) * 0.55
      ctx.lineWidth = 5
      ctx.stroke()
      ctx.restore()
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, world: World): void {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (const p of world.particles) {
      const t = Math.max(0, p.life / p.maxLife)
      ctx.globalAlpha = t
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size * (0.4 + t * 0.8), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawPopups(ctx: CanvasRenderingContext2D, world: World): void {
    ctx.save()
    ctx.textAlign = 'center'
    for (const popup of world.popups) {
      const t = Math.max(0, popup.life / popup.maxLife)
      ctx.globalAlpha = t
      ctx.font = `800 ${popup.size}px "Pretendard", system-ui, sans-serif`
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(4, 6, 14, 0.8)'
      ctx.strokeText(popup.text, popup.x, popup.y)
      ctx.fillStyle = popup.color
      ctx.fillText(popup.text, popup.x, popup.y)
    }
    ctx.restore()
  }

  private drawVignette(ctx: CanvasRenderingContext2D): void {
    const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.78)
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)')
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.42)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)
  }

  private drawTitleVignette(ctx: CanvasRenderingContext2D, now: number): void {
    ctx.save()
    ctx.globalAlpha = 0.5 + Math.sin(now * 0.002) * 0.06
    const grad = ctx.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, 'rgba(6, 8, 20, 0.5)')
    grad.addColorStop(1, 'rgba(6, 8, 20, 0.72)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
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

/** Re-exported so geometry constants stay in one place for the renderer. */
export const BOARD = { W, H, PLAY, FLIPPER_LEFT, FLIPPER_RIGHT, GATE }
