import { createBall, resetBallIds, type Ball } from './ball'
import {
  ARROW_DAMAGE_PER_STACK,
  ARROW_RADIUS,
  ARROW_KNOCK_SPEED,
  ARROW_SPREAD,
  MAX_ARROWS,
  arrowTuning,
  createArrow,
  flipperArrowInterval,
  wallArrowInterval,
  type Arrow,
  type ArrowSource,
} from './arrows'
import {
  BALL_BASE_DAMAGE,
  BALL_BASE_R,
  BUMPER_KICK,
  DRAIN_PENALTY,
  DRAIN_PENALTY_MULTIBALL,
  FIELD_CX,
  FLIPPER_LEFT,
  FLIPPER_REST_BOUNCE,
  FLIPPER_RIGHT,
  FLIPPER_SWING_BOUNCE,
  GATE,
  GATE_MAX_HP,
  GRAVITY,
  H,
  LANE,
  LANE_GATE,
  MACHINE_BOUNCE,
  MACHINE_SLOTS,
  MAX_BALL_SPEED,
  MONSTER_BOUNCE,
  MULTIBALL_RESPAWN_DELAY,
  PATH_INFO,
  PLUNGER_CHARGE,
  PLUNGER_RECOIL,
  PLAY,
  RESPAWN_DELAY,
  WALL_BOUNCE,
  WALL_R,
  WALLS,
} from './constants'
import {
  FLIPPER_MAX_OMEGA,
  Flipper,
  flipperCollisionRadius,
  flipperKickDirection,
  flipperKickSpeed,
} from './flipper'
import { clamp, circleCircle, circleSegment, type SegmentHit } from './geometry'
import {
  acceleratorProfile,
  ballistaProfile,
  bumperProfile,
  clampLevel,
  coilProfile,
  createMachine,
  furnaceProfile,
  levelUpMachine,
  MACHINE_LABEL,
  machineRadius,
  type Machine,
  type MachineType,
} from './machines'
import {
  createMonster,
  knockbackResist,
  resetMonsterIds,
  syncMonsterPosition,
  WIZARD_AURA_RADIUS,
  WIZARD_BUFF_SPEED,
  WIZARD_BUFF_TIME,
  WIZARD_CAST_ANIM,
  WIZARD_CAST_INTERVAL,
  type Monster,
  type MonsterType,
} from './monster'
import { RNG } from './rng'
import { buildWave, type SpawnEntry } from './waves'

export type GameEventType =
  | 'plunger'
  | 'launch'
  | 'wall'
  | 'flipper'
  | 'bumper'
  | 'coil'
  | 'furnace'
  | 'accelerator'
  | 'arrow'
  | 'pierce'
  | 'hit'
  | 'kill'
  | 'gateHit'
  | 'gateDown'
  | 'ballLost'
  | 'drain'
  | 'nudge'
  | 'boss'
  | 'bossRepair'
  | 'waveStart'
  | 'waveClear'
  | 'cast'
  | 'upgrade'
  | 'gameOver'

export interface GameEvent {
  type: GameEventType
  x?: number
  y?: number
  value?: number
}

export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  gravity: number
}

export interface Popup {
  x: number
  y: number
  vy: number
  text: string
  color: string
  size: number
  life: number
  maxLife: number
}

export type PlungerPhase = 'idle' | 'charge' | 'release'

/** The visible state of the plunger spring (read by the renderer). */
export interface Plunger {
  phase: PlungerPhase
  /** Progress through the current phase, 0..1. */
  t: number
  /** How far the spring plate is pushed down, in logical units. */
  squash: number
}

export interface Arc {
  x1: number
  y1: number
  x2: number
  y2: number
  life: number
  maxLife: number
  color: string
}

/** An expanding dot ring: impact shockwaves and the wizard's aura. */
export interface Shockwave {
  x: number
  y: number
  /** Dot radius at birth and at the end of its life. */
  r0: number
  r1: number
  life: number
  maxLife: number
  color: string
}

/**
 * A short bright streak left behind when the ball punches straight through a
 * monster it just killed. `angle` is the ball's heading, so the slash reads as
 * the line the ball is travelling on.
 */
export interface Slash {
  x: number
  y: number
  angle: number
  len: number
  life: number
  maxLife: number
  color: string
}

/** Player-wide permanent modifiers, driven by the roguelite upgrade cards. */
export interface Mods {
  ballDamage: number
  ballSize: number
  flipperPower: number
  flipperSize: number
  maxBalls: number
  knockback: number
  fireLevel: number
  chainLevel: number
  splitLevel: number
  /** Extra arrows in every flipper / wall / ballista volley. */
  arrowVolley: number
  /** Damage stacks for every arrow (see `arrowTuning`). */
  arrowPower: number
  /** Extra bodies an arrow passes through. */
  arrowPierce: number
  /**
   * `플리퍼 화살` skill stacks. 0 means the flipper looses no arrows at all —
   * the skill has to be drafted before a shot does anything but hit the ball.
   */
  flipperArrowSkill: number
  /** `벽면 화살` skill stacks; 0 leaves a wall bounce with no volley. */
  wallArrowSkill: number
}

export function defaultMods(): Mods {
  return {
    ballDamage: 1,
    ballSize: 0,
    flipperPower: 1,
    flipperSize: 1,
    maxBalls: 1,
    knockback: 1,
    fireLevel: 0,
    chainLevel: 0,
    splitLevel: 0,
    arrowVolley: 0,
    arrowPower: 0,
    arrowPierce: 0,
    flipperArrowSkill: 0,
    wallArrowSkill: 0,
  }
}

const MONSTER_COLOR: Record<MonsterType, string> = {
  goblin: '#8dff9a',
  scout: '#ffd166',
  orc: '#ff8a5b',
  boss: '#c084ff',
  goblin_warrior: '#b9f7c4',
  goblin_wizard: '#a98bff',
  undead_knight: '#9dffe8',
}

export class World {
  readonly rng: RNG
  mods: Mods = defaultMods()

  flippers: Flipper[]
  machines: Machine[] = []
  balls: Ball[] = []
  monsters: Monster[] = []

  particles: Particle[] = []
  popups: Popup[] = []
  arcs: Arc[] = []
  shockwaves: Shockwave[] = []
  slashes: Slash[] = []
  arrows: Arrow[] = []
  events: GameEvent[] = []

  gate = { hp: GATE_MAX_HP, maxHp: GATE_MAX_HP, flash: 0 }
  plunger: Plunger = { phase: 'idle', t: 0, squash: 0 }

  /** Per-flipper gap between arrow releases (a shot releases one volley). */
  flipperArrowCd: [number, number] = [0, 0]
  /** Shared gap between the arrows released by wall bounces. */
  wallArrowCd = 0
  /** How many monsters the ball has punched straight through this run. */
  pierceKills = 0
  arrowShots = 0

  spawnQueue: SpawnEntry[] = []
  wave = 0
  waveElapsed = 0
  elapsed = 0
  score = 0
  kills = 0
  combo = 0
  comboTimer = 0
  shake = 0
  nudgeCd = 0
  readonly nudgeMax = 2.4

  private respawnTimer = 0
  /** Permanent balls still waiting on the spring (multiball top-up). */
  private respawnQueue = 0
  /**
   * Permanent balls (ttl === 0) that left the field since the last step. The
   * drain cost is settled once per step, so a multiball wiped in one frame is
   * charged like a single wipe instead of a penalty per ball.
   */
  private drainedPermanent = 0

  constructor(rng: RNG = new RNG(1)) {
    this.rng = rng
    resetBallIds()
    resetMonsterIds()
    this.flippers = [
      new Flipper({
        pivot: { ...FLIPPER_LEFT.pivot },
        length: FLIPPER_LEFT.length,
        thickness: FLIPPER_LEFT.thickness,
        restAngle: FLIPPER_LEFT.restAngle,
        activeAngle: FLIPPER_LEFT.activeAngle,
      }),
      new Flipper({
        pivot: { ...FLIPPER_RIGHT.pivot },
        length: FLIPPER_RIGHT.length,
        thickness: FLIPPER_RIGHT.thickness,
        restAngle: FLIPPER_RIGHT.restAngle,
        activeAngle: FLIPPER_RIGHT.activeAngle,
      }),
    ]
    // The two starting bumpers sit in the first free slots.
    this.installMachine('bumper', 0)
    this.installMachine('bumper', 1)
  }

  // ------------------------------------------------------------- field setup

  /** Installs a machine into the first free slot (or a specific one). */
  installMachine(type: MachineType, slotIndex?: number): Machine | null {
    let slot = slotIndex
    if (slot === undefined || slot < 0 || slot >= MACHINE_SLOTS.length) {
      slot = MACHINE_SLOTS.findIndex(
        (s) => !this.machines.some((m) => m.x === s.x && m.y === s.y),
      )
    }
    if (slot < 0 || slot >= MACHINE_SLOTS.length) return null
    const pos = MACHINE_SLOTS[slot]
    if (this.machines.some((m) => m.x === pos.x && m.y === pos.y && m.type === type)) {
      const existing = this.machines.find((m) => m.x === pos.x && m.y === pos.y)!
      existing.level = clampLevel(existing.level + 1)
      existing.r = machineRadius(type, existing.level)
      return existing
    }
    if (this.machines.some((m) => m.x === pos.x && m.y === pos.y)) return null
    const machine = createMachine(type, pos.x, pos.y)
    this.machines.push(machine)
    return machine
  }

  get freeSlotCount(): number {
    return MACHINE_SLOTS.filter((s) => !this.machines.some((m) => m.x === s.x && m.y === s.y))
      .length
  }

  /**
   * Builds up a machine that is already on the field (Lv.1 -> Lv.2 -> Lv.3).
   * The lowest-level one of that type takes the upgrade, so a field with two
   * bumpers levels them evenly instead of leaving one behind.
   */
  upgradeMachine(type: MachineType): Machine | null {
    const machine = levelUpMachine(this.machines, type)
    if (!machine) return null
    this.burst(machine.x, machine.y, '#ffd166', 12, 130)
    this.popups.push({
      x: machine.x,
      y: machine.y - machine.r - 8,
      vy: -40,
      text: `${MACHINE_LABEL[type]} Lv.${machine.level}`,
      color: '#ffd166',
      size: 11,
      life: 1.1,
      maxLife: 1.1,
    })
    this.events.push({ type: 'upgrade', x: machine.x, y: machine.y, value: machine.level })
    return machine
  }

  // ------------------------------------------------------------------ waves

  beginWave(wave: number): void {
    this.wave = wave
    this.waveElapsed = 0
    this.spawnQueue = buildWave(wave, this.rng)
  }

  isWaveCleared(): boolean {
    return this.wave > 0 && this.spawnQueue.length === 0 && this.monsters.length === 0
  }

  // ------------------------------------------------------------------ balls

  setFlipper(side: 'left' | 'right', pressed: boolean): void {
    const flipper = this.flippers[side === 'left' ? 0 : 1]
    if (pressed) {
      if (!flipper.active) this.events.push({ type: 'flipper', value: side === 'left' ? 0 : 1 })
      flipper.press()
    } else {
      flipper.release()
    }
  }

  releaseFlippers(): void {
    this.flippers[0].release()
    this.flippers[1].release()
  }

  get ballRadius(): number {
    return BALL_BASE_R + this.mods.ballSize
  }

  launchBall(angle = 0): Ball {
    // Only one ball can sit on the spring; an older one is let go (it will be
    // caught by the lane watchdog and shot again).
    for (const other of this.balls) other.held = false
    const ball = createBall(LANE.cx, LANE.plateY - this.ballRadius, 0, 0, this.ballRadius)
    ball.held = true
    ball.launchAngle = angle
    if (this.mods.fireLevel > 0) ball.fireT = 999
    this.balls.push(ball)
    this.plunger.phase = 'charge'
    this.plunger.t = 0
    this.plunger.squash = 0
    this.events.push({ type: 'plunger', x: LANE.cx, y: LANE.plateY })
    return ball
  }

  /** Pulls the spring and lets go: the ball is on its way up the lane. */
  private fireBall(ball: Ball, power: number): void {
    ball.held = false
    ball.laneT = 0
    ball.x = LANE.cx
    ball.y = LANE.plateY - ball.r
    ball.vx = Math.sin(ball.launchAngle) * LANE.speed * 0.45 * power
    ball.vy = -LANE.speed * power
    this.shake = Math.max(this.shake, 2.5)
    this.events.push({ type: 'launch', x: ball.x, y: ball.y })
  }

  private fireHeldBall(): void {
    this.plunger.phase = 'release'
    this.plunger.t = 0
    this.plunger.squash = 0
    const held = this.balls.find((ball) => ball.held)
    if (held) this.fireBall(held, 1)
  }

  /** Fires the spring right away instead of waiting out the charge. */
  releasePlunger(): boolean {
    if (!this.balls.some((ball) => ball.held)) return false
    this.fireHeldBall()
    return true
  }

  /**
   * Runs the spring: charge, shot, recoil. Also re-shoots any ball that found
   * its way back into the lane, so the lane can never swallow a ball for good.
   */
  private updatePlunger(dt: number): void {
    if (this.plunger.phase === 'charge') {
      this.plunger.t = Math.min(1, this.plunger.t + dt / PLUNGER_CHARGE)
      this.plunger.squash = LANE.squash * this.plunger.t * this.plunger.t
      const held = this.balls.find((ball) => ball.held)
      if (held) {
        held.x = LANE.cx
        held.y = LANE.plateY - held.r + this.plunger.squash
        held.vx = 0
        held.vy = 0
      }
      if (this.plunger.t >= 1) this.fireHeldBall()
    } else if (this.plunger.phase === 'release') {
      this.plunger.t = Math.min(1, this.plunger.t + dt / PLUNGER_RECOIL)
      this.plunger.squash = -2.6 * Math.sin(this.plunger.t * Math.PI) * (1 - this.plunger.t)
      if (this.plunger.t >= 1) {
        this.plunger.phase = 'idle'
        this.plunger.t = 0
        this.plunger.squash = 0
      }
    }

    for (const ball of this.balls) {
      if (ball.held) continue
      const inLane = ball.x > LANE.innerX + WALL_R + 1 && ball.y > LANE.mouthY - 30
      if (!inLane) {
        ball.laneT = 0
        continue
      }
      if (Math.hypot(ball.vx, ball.vy) > 90) {
        ball.laneT = 0
        continue
      }
      ball.laneT += dt
      if (ball.laneT > 0.35) {
        ball.laneT = 0
        this.fireBall(ball, 0.94)
        if (this.plunger.phase === 'idle') {
          this.plunger.phase = 'release'
          this.plunger.t = 0
        }
      }
    }
  }

  /** Extra permanent ball (multiball upgrade). */
  addBall(): void {
    const angle = this.rng.range(-0.22, 0.22)
    const ball = createBall(LANE.cx, LANE.plateY - this.ballRadius, 0, 0, this.ballRadius)
    ball.launchAngle = angle
    if (this.mods.fireLevel > 0) ball.fireT = 999
    this.balls.push(ball)
    this.fireBall(ball, 0.94)
    if (this.plunger.phase === 'idle') {
      this.plunger.phase = 'release'
      this.plunger.t = 0
    }
  }

  private spawnTempBall(x: number, y: number): void {
    const angle = this.rng.range(-Math.PI * 0.85, -Math.PI * 0.15)
    const speed = 460
    const ball = createBall(
      x,
      y,
      Math.cos(angle) * speed,
      Math.sin(angle) * speed,
      this.ballRadius * 0.85,
    )
    ball.ttl = 7
    if (this.mods.fireLevel > 0) ball.fireT = 999
    this.balls.push(ball)
    this.events.push({ type: 'launch', x, y })
  }

  nudge(direction: -1 | 0 | 1): boolean {
    if (this.nudgeCd > 0) return false
    this.nudgeCd = this.nudgeMax
    this.shake = Math.max(this.shake, 6)
    for (const ball of this.balls) {
      if (direction === 0) ball.vx += this.rng.range(-110, 110)
      else ball.vx += direction * this.rng.range(130, 190)
      ball.vy -= this.rng.range(45, 85)
    }
    this.events.push({ type: 'nudge' })
    return true
  }

  // ------------------------------------------------------------------- step

  step(dt: number): void {
    if (dt <= 0) return
    this.elapsed += dt
    this.waveElapsed += dt
    this.shake = Math.max(0, this.shake - dt * 26)
    this.gate.flash = Math.max(0, this.gate.flash - dt * 2.2)
    this.nudgeCd = Math.max(0, this.nudgeCd - dt)
    this.comboTimer = Math.max(0, this.comboTimer - dt)
    this.flipperArrowCd[0] = Math.max(0, this.flipperArrowCd[0] - dt)
    this.flipperArrowCd[1] = Math.max(0, this.flipperArrowCd[1] - dt)
    this.wallArrowCd = Math.max(0, this.wallArrowCd - dt)
    if (this.comboTimer === 0) this.combo = 0

    this.spawnDue()
    this.updatePlunger(dt)
    for (const flipper of this.flippers) flipper.update(dt)
    this.updateMonsters(dt)
    for (const machine of this.machines) {
      machine.cd = Math.max(0, machine.cd - dt)
      machine.flash = Math.max(0, machine.flash - dt * 3.2)
      machine.phase += dt
      this.updateMachineTimers(machine, dt)
    }
    for (const ball of this.balls) this.updateBall(ball, dt)
    this.updateArrows(dt)
    this.balls = this.balls.filter((b) => b.alive)
    this.monsters = this.monsters.filter((m) => m.alive)
    this.updateEffects(dt)
    this.updateRespawn(dt)
  }

  private spawnDue(): void {
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].at <= this.waveElapsed) {
      const entry = this.spawnQueue.shift()!
      const monster = createMonster(entry.type, entry.lane, this.wave)
      this.monsters.push(monster)
      if (entry.type === 'boss') {
        this.events.push({ type: 'boss', x: monster.x, y: monster.y })
        this.shake = Math.max(this.shake, 5)
      }
    }
  }

  private updateBall(ball: Ball, dt: number): void {
    if (!ball.alive) return
    // A ball on the plunger is owned by the spring until it is fired.
    if (ball.held) return
    for (const [id, remaining] of ball.hitCooldowns) {
      const next = remaining - dt
      if (next <= 0) ball.hitCooldowns.delete(id)
      else ball.hitCooldowns.set(id, next)
    }
    if (ball.fireT > 0 && ball.fireT < 900) ball.fireT = Math.max(0, ball.fireT - dt)
    if (ball.pierceT > 0) ball.pierceT = Math.max(0, ball.pierceT - dt)
    if (ball.ttl > 0) {
      ball.ttl -= dt
      if (ball.ttl <= 0) {
        this.popBall(ball, false)
        return
      }
    }

    ball.vy += GRAVITY * dt
    const speed = Math.hypot(ball.vx, ball.vy)
    if (speed > MAX_BALL_SPEED) {
      const k = MAX_BALL_SPEED / speed
      ball.vx *= k
      ball.vy *= k
    }
    // Anti-wedge: a ball that keeps moving but never gets anywhere (wedged in a
    // pocket, or hopping straight up and down on a bumper) gets a nudge so the
    // table never holds it forever. Net displacement alone is not enough — a
    // ball creeping down a ramp is slow but is on its way — so the watch also
    // looks at how far the ball travelled without making progress.
    ball.stuckT += dt
    if (ball.stuckT > 1.2) {
      const net = Math.hypot(ball.x - ball.anchorX, ball.y - ball.anchorY)
      const travelled = ball.stuckPath
      const stuck = net < 46 && (travelled > 90 || speed < 20)
      ball.stuckT = 0
      ball.stuckPath = 0
      ball.anchorX = ball.x
      ball.anchorY = ball.y
      if (stuck) {
        const towardCenter = ball.x < FIELD_CX ? 1 : -1
        ball.vx += this.rng.range(150, 260) * towardCenter + this.rng.range(-40, 40)
        ball.vy -= this.rng.range(390, 470)
        this.burst(ball.x, ball.y, '#9ad8ff', 5, 100)
        this.events.push({ type: 'nudge', x: ball.x, y: ball.y })
      }
    }
    ball.stuckPath += speed * dt
    ball.x += ball.vx * dt
    ball.y += ball.vy * dt
    ball.spin += speed * dt * 0.012

    ball.trail.push({ x: ball.x, y: ball.y })
    if (ball.trail.length > 12) ball.trail.shift()

    this.collideWalls(ball)
    this.collideFlippers(ball)
    this.collideMachines(ball)
    this.collideMonsters(ball)
    // Collisions may add energy (bumpers, flippers); the table still has a
    // top speed, so nothing leaves a hit at a speed the player cannot follow.
    this.limitSpeed(ball)

    if (ball.y - ball.r > H + 40 || ball.x < PLAY.left - 120 || ball.x > PLAY.right + 120) {
      this.popBall(ball, true)
    } else if (ball.y - ball.r > GATE.top + 10 && Math.abs(ball.x - GATE.cx) < GATE.halfW + 6) {
      // swallowed by the castle gate (the only drain the walls leave open)
      this.popBall(ball, true)
    }
  }

  /** Caps a ball at MAX_BALL_SPEED without changing its direction. */
  private limitSpeed(ball: Ball): void {
    const speed = Math.hypot(ball.vx, ball.vy)
    if (speed <= MAX_BALL_SPEED) return
    const k = MAX_BALL_SPEED / speed
    ball.vx *= k
    ball.vy *= k
  }

  private popBall(ball: Ball, drained: boolean): void {
    if (!ball.alive) return
    ball.alive = false
    if (drained) {
      this.burst(ball.x, ball.y, '#5ee7ff', 8, 120)
      this.events.push({ type: 'ballLost', x: ball.x, y: ball.y })
      // Temporary split balls cost nothing; a permanent ball's drain is settled
      // in updateRespawn once the whole step's losses are known.
      if (ball.ttl === 0) this.drainedPermanent += 1
    }
  }

  /**
   * Settles the permanent balls lost this step. A drain is completely free:
   * both penalties are zero, so the gate keeps its HP and shows no hit
   * feedback — no red flash, no screen shake, no -n popup. What stays is the
   * drain cue the player hears and the respawn the loss queues up.
   *
   * The wiped/multiball split is kept so a nonzero penalty can be dialled back
   * in from constants.ts without touching this path.
   */
  private settleDrains(): void {
    if (this.drainedPermanent === 0) return
    const remaining = this.balls.filter((ball) => ball.alive && ball.ttl === 0).length
    const wiped = remaining === 0
    const penalty = wiped ? DRAIN_PENALTY : this.drainedPermanent * DRAIN_PENALTY_MULTIBALL
    this.drainedPermanent = 0

    if (penalty > 0) {
      this.gate.hp = Math.max(0, this.gate.hp - penalty)
      this.gate.flash = Math.max(this.gate.flash, wiped ? 0.5 : 0.3)
      this.shake = Math.max(this.shake, wiped ? 4 : 2)
    }
    // The cue fires either way: the loss should still be heard, just not felt
    // on the gate.
    this.events.push({ type: 'drain', value: penalty })
    if (wiped) {
      this.combo = 0
      this.comboTimer = 0
      // A fresh set waits longer than a single multiball top-up.
      this.respawnTimer = RESPAWN_DELAY
    }
    if (this.gate.hp <= 0) this.events.push({ type: 'gateDown' })
  }

  private updateRespawn(dt: number): void {
    this.settleDrains()

    // Multiball keeps its count: a permanent ball that drains is replaced once
    // the spring is free, so the player never drops back to a single ball.
    // Temporary split balls (ttl > 0) are not part of the count and still
    // expire on their own.
    const permanent = this.balls.reduce((n, ball) => (ball.ttl > 0 ? n : n + 1), 0)
    const deficit = this.mods.maxBalls - permanent - this.respawnQueue
    if (deficit > 0) {
      this.respawnQueue += deficit
      this.respawnTimer = Math.max(this.respawnTimer, MULTIBALL_RESPAWN_DELAY)
    }
    if (this.respawnQueue <= 0) return

    this.respawnTimer -= dt
    if (this.respawnTimer > 0) return
    // One ball at a time, and only onto an idle spring.
    if (this.plunger.phase !== 'idle' || this.balls.some((ball) => ball.held)) return
    this.launchBall()
    this.respawnQueue -= 1
    this.respawnTimer = MULTIBALL_RESPAWN_DELAY
  }

  // -------------------------------------------------------------- collisions

  private collideWalls(ball: Ball): void {
    const impact = Math.hypot(ball.vx, ball.vy)
    if (ball.x - ball.r < PLAY.left) {
      ball.x = PLAY.left + ball.r
      if (ball.vx < 0) {
        ball.vx = -ball.vx * WALL_BOUNCE.side
        this.releaseWallArrows(ball, ball.x, ball.y, impact)
      }
    } else if (ball.x + ball.r > PLAY.right) {
      ball.x = PLAY.right - ball.r
      if (ball.vx > 0) {
        ball.vx = -ball.vx * WALL_BOUNCE.side
        this.releaseWallArrows(ball, ball.x, ball.y, impact)
      }
    }
    if (ball.y - ball.r < PLAY.top) {
      ball.y = PLAY.top + ball.r
      if (ball.vy < 0) {
        ball.vy = -ball.vy * WALL_BOUNCE.top
        this.releaseWallArrows(ball, ball.x, ball.y, impact)
      }
    }

    for (const wall of WALLS) {
      const hit = circleSegment(
        ball.x,
        ball.y,
        ball.r,
        wall.ax,
        wall.ay,
        wall.bx,
        wall.by,
        wall.r,
      )
      if (!hit) continue
      ball.x += hit.nx * hit.depth
      ball.y += hit.ny * hit.depth
      const vn = ball.vx * hit.nx + ball.vy * hit.ny
      if (vn < 0) {
        const e = WALL_BOUNCE.stone
        ball.vx -= (1 + e) * vn * hit.nx
        ball.vy -= (1 + e) * vn * hit.ny
        this.releaseWallArrows(ball, hit.px, hit.py, impact)
      }
    }

    // One-way gate at the lane mouth: it only exists for a ball trying to
    // travel back into the plunger lane, so the shot can always get out.
    if (ball.vx * LANE_GATE.nx + ball.vy * LANE_GATE.ny < 0) {
      const hit = circleSegment(
        ball.x,
        ball.y,
        ball.r,
        LANE_GATE.ax,
        LANE_GATE.ay,
        LANE_GATE.bx,
        LANE_GATE.by,
        LANE_GATE.r,
      )
      if (hit) {
        ball.x += hit.nx * hit.depth
        ball.y += hit.ny * hit.depth
        const vn = ball.vx * hit.nx + ball.vy * hit.ny
        if (vn < 0) {
          const e = WALL_BOUNCE.gate
          ball.vx -= (1 + e) * vn * hit.nx
          ball.vy -= (1 + e) * vn * hit.ny
        }
      }
    }
  }

  private collideFlippers(ball: Ball): void {
    this.flippers.forEach((flipper, index) => {
      const omega = flipper.angularVelocity
      // The two flippers swing in opposite rotational directions; a swing only
      // counts when it drives upward into the ball.
      const swingDir = Math.sign(flipper.config.activeAngle - flipper.config.restAngle) || -1
      const swinging = flipper.active && omega * swingDir > 3

      // While the flipper is on its way up, its capsule reaches a little
      // further than the art: a stroke that would only graze the rubber still
      // makes contact, so timed presses stop feeling like near misses.
      const reach = flipperCollisionRadius(flipper.radius, swinging)

      // A full-speed swing moves the tip farther in one step than a ball is
      // wide. The pose at the end of the step is checked first — a ball resting
      // on the paddle is caught exactly as it always was. Only when that pose
      // has already moved past the ball is the arc the flipper swept checked,
      // so a fast stroke cannot slip over the ball between two frames. A
      // flipper falling back down has only its current pose: it strikes
      // nothing on the way.
      const current = this.flipperHit(ball, flipper, flipper.angle, reach)
      const contacts: SegmentHit[] = current ? [current] : []
      if (swinging) {
        for (const angle of flipper.sweepAngles()) {
          const swept = this.flipperHit(ball, flipper, angle, reach)
          if (swept) contacts.push(swept)
        }
      }
      if (contacts.length === 0) return
      // How the ball leaves the paddle is decided from the pose at the end of
      // the step when it touches; otherwise from the first pose of the arc
      // that does.
      const hit = current ?? contacts[0]

      ball.x += hit.nx * hit.depth
      ball.y += hit.ny * hit.depth

      // The flipper is a solid body, so the ball's own approach bounces off it
      // — softly when the flipper is resting, so the ball settles onto it and
      // rolls down instead of popping up.
      const vn = ball.vx * hit.nx + ball.vy * hit.ny
      if (vn < 0) {
        const e = swinging ? FLIPPER_SWING_BOUNCE : FLIPPER_REST_BOUNCE
        ball.vx -= (1 + e) * vn * hit.nx
        ball.vy -= (1 + e) * vn * hit.ny
      }

      // The swing's energy is added by contact position, as a lever works: a
      // knock near the pivot only nudges the ball, the middle lifts it cleanly,
      // and a catch right at the tip sends it out hardest (the table's speed
      // cap still applies afterwards).
      //
      // It lands once per swing: the flipper keeps rotating through the ball
      // for several frames, and re-applying the impulse each frame would stack
      // the kick until every hit on the face sat at the speed cap.
      //
      // The normal test is loose on purpose: a ball resting just under the
      // rounded edge still gets scooped up by a swing (its kick direction is
      // forced upward), where `ny < -0.05` used to let that scrape fall dead.
      //
      // The contact that kicks is the most upward one of the step: on the face
      // every pose agrees, but at the tip the end pose can be scraping the side
      // while an earlier pose of the same stroke met the face — that face
      // contact is the shot the player made.
      const kick = contacts.reduce((best, c) => (c.ny < best.ny ? c : best), hit)
      const kickU = clamp(
        Math.hypot(kick.px - flipper.pivot.x, kick.py - flipper.pivot.y) / Math.max(1, flipper.length),
        0,
        1,
      )
      if (swinging && kick.ny < 0.25 && ball.flipSwing.get(index) !== flipper.swingId) {
        const swing = Math.min(Math.abs(omega), FLIPPER_MAX_OMEGA) / FLIPPER_MAX_OMEGA
        const target = flipperKickSpeed(kickU, swing) * this.mods.flipperPower
        // Point the shot up the field rather than along a tip's side normal.
        const dir = flipperKickDirection(kick, flipper.pointVelocity(kick.px, kick.py), kickU)
        const along = ball.vx * dir.x + ball.vy * dir.y
        if (along < target) {
          ball.flipSwing.set(index, flipper.swingId)
          ball.vx += (target - along) * dir.x
          ball.vy += (target - along) * dir.y
          this.releaseFlipperArrows(index, ball)
        }
      }
    })
  }

  /** Capsule contact with the flipper held at one angle. */
  private flipperHit(
    ball: Ball,
    flipper: Flipper,
    angle: number,
    reach: number,
  ): ReturnType<typeof circleSegment> {
    const tip = flipper.tipAt(angle)
    return circleSegment(
      ball.x,
      ball.y,
      ball.r,
      flipper.pivot.x,
      flipper.pivot.y,
      tip.x,
      tip.y,
      reach,
    )
  }

  private collideMachines(ball: Ball): void {
    for (const machine of this.machines) {
      const dx = ball.x - machine.x
      const dy = ball.y - machine.y
      const dist = Math.hypot(dx, dy)
      const nx = dist > 1e-6 ? dx / dist : 0
      const ny = dist > 1e-6 ? dy / dist : -1

      if (machine.type === 'furnace') {
        if (dist < machine.r + 24) {
          if (machine.cd <= 0) {
            machine.cd = 0.45
            machine.flash = 1
            ball.fireT = Math.max(ball.fireT, furnaceProfile(machine.level).fireSeconds)
            this.events.push({ type: 'furnace', x: machine.x, y: machine.y })
          }
        }
        continue
      }

      if (dist >= machine.r + ball.r) continue

      const vn = ball.vx * nx + ball.vy * ny
      ball.x = machine.x + nx * (machine.r + ball.r)
      ball.y = machine.y + ny * (machine.r + ball.r)
      if (vn < 0) {
        ball.vx -= (1 + MACHINE_BOUNCE) * vn * nx
        ball.vy -= (1 + MACHINE_BOUNCE) * vn * ny
      }

      if (machine.type === 'bumper') {
        ball.vx += nx * BUMPER_KICK
        ball.vy += ny * BUMPER_KICK
        if (machine.cd <= 0) {
          machine.cd = 0.12
          machine.flash = 1
          this.bumperShock(machine)
          this.events.push({ type: 'bumper', x: machine.x, y: machine.y })
        }
      } else if (machine.type === 'coil') {
        if (machine.cd <= 0) {
          machine.cd = 0.55
          machine.flash = 1
          this.coilZap(machine)
          this.events.push({ type: 'coil', x: machine.x, y: machine.y })
        }
      } else if (machine.type === 'accelerator') {
        if (machine.cd <= 0) {
          machine.cd = 0.35
          machine.flash = 1
          const profile = acceleratorProfile(machine.level)
          const speed = Math.hypot(ball.vx, ball.vy)
          if (speed > 1) {
            const target = Math.min(MAX_BALL_SPEED, Math.max(speed, 880) * profile.boost)
            const k = target / speed
            ball.vx *= k
            ball.vy *= k
          }
          if (profile.pierce > 0) {
            ball.pierceT = Math.max(ball.pierceT, profile.pierce)
            ball.pierceKnock = Math.max(ball.pierceKnock, profile.pierceKnock)
          }
          this.events.push({ type: 'accelerator', x: machine.x, y: machine.y })
          this.burst(machine.x, machine.y, '#5ee7ff', 5, 90)
        }
      }
    }
  }

  private collideMonsters(ball: Ball): void {
    for (const monster of this.monsters) {
      if (!monster.alive) continue
      const mx = monster.x + monster.kx
      const my = monster.y + monster.ky
      const hit = circleCircle(ball.x, ball.y, ball.r, mx, my, monster.r + 3)
      if (!hit) continue

      const cd = ball.hitCooldowns.get(monster.id) ?? 0
      let killed = false
      if (cd <= 0) {
        ball.hitCooldowns.set(monster.id, 0.09)
        const speed = Math.hypot(ball.vx, ball.vy)
        this.hitMonster(monster, this.rollDamage(ball, speed), hit.nx, hit.ny, speed)
        killed = !monster.alive
        // A piercing ball (accelerator Lv.2+) shoves each body aside without
        // ever being bounced back.
        if (ball.pierceT > 0) {
          const resist = knockbackResist(monster.type)
          const knock = (ball.pierceKnock || 3.2) * this.mods.knockback * resist
          monster.kx += hit.nx * knock
          monster.ky += hit.ny * knock
        }
      }
      if (ball.pierceT > 0) continue

      // PIERCE ON KILL: a body that dies to this touch no longer bounces the
      // ball. The ball keeps its line and (almost) its speed and goes straight
      // through, so a well-aimed shot can carve a whole line out of a pack.
      if (killed) {
        this.pierceThrough(ball, monster)
        continue
      }

      ball.x -= hit.nx * hit.depth
      ball.y -= hit.ny * hit.depth
      const vn = ball.vx * hit.nx + ball.vy * hit.ny
      if (vn > 0) {
        const e = MONSTER_BOUNCE
        ball.vx -= (1 + e) * vn * hit.nx
        ball.vy -= (1 + e) * vn * hit.ny
      }
    }
  }

  /**
   * The kill has already been scored; this is the reward that follows it. The
   * ball keeps its heading and 99% of its speed, a white slash is laid along
   * that line, and a cyan ring snaps out so the punch-through reads even in a
   * crowded lane.
   */
  private pierceThrough(ball: Ball, monster: Monster): void {
    const x = monster.x + monster.kx
    const y = monster.y + monster.ky
    const angle = Math.atan2(ball.vy, ball.vx)
    this.slashes.push({
      x,
      y,
      angle,
      len: 18 + monster.r * 1.4,
      life: 0.24,
      maxLife: 0.24,
      color: '#eaffff',
    })
    this.ring(x, y, 3, monster.r + 16, '#9ff5ff', 0.26)
    this.burst(x - Math.cos(angle) * 4, y - Math.sin(angle) * 4, '#ffffff', 4, 150)
    this.pierceKills += 1
    this.events.push({ type: 'pierce', x, y })
    // Barely a touch of drag: the shot should still feel like it went through.
    ball.vx *= 0.99
    ball.vy *= 0.99
  }

  // ------------------------------------------------------------------ arrows

  /** Closest living monster to a point, or null when the field is empty. */
  nearestMonster(x: number, y: number): Monster | null {
    let best: Monster | null = null
    let bestD = Infinity
    for (const monster of this.monsters) {
      if (!monster.alive) continue
      const d = Math.hypot(monster.x + monster.kx - x, monster.y + monster.ky - y)
      if (d < bestD) {
        bestD = d
        best = monster
      }
    }
    return best
  }

  /**
   * Releases one volley from `(x, y)` along `angle`, fanned by `spread` so a
   * multi-arrow volley stays a shallow fan around the same line. Nothing is
   * aimed: a flipper or wall volley takes the ball's own post-impact heading,
   * so the line the player's shot produced is the line the arrows fly. Only the
   * ballista, a bought turret, hands in an angle taken from the nearest body.
   *
   * Returns false when the field is empty, so a source never spends its
   * cooldown (or its sound) on a field with nothing on it.
   */
  releaseArrows(
    x: number,
    y: number,
    source: ArrowSource,
    count: number,
    damage: number,
    pierce: number,
    angle: number,
    spread = ARROW_SPREAD,
  ): boolean {
    if (!this.monsters.some((monster) => monster.alive)) return false
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * spread
      const arrow = createArrow(x, y, angle + offset, damage, pierce, source)
      this.arrows.push(arrow)
    }
    while (this.arrows.length > MAX_ARROWS) this.arrows.shift()
    this.arrowShots += count
    this.events.push({ type: 'arrow', x, y })
    return true
  }

  /** Angle from a point to the nearest living monster, or null when empty. */
  aimAngleAtNearest(x: number, y: number): number | null {
    const target = this.nearestMonster(x, y)
    if (!target) return null
    return Math.atan2(target.y + target.ky - y, target.x + target.kx - x)
  }

  /**
   * A flipper shot looses a volley from the rubber, straight along the line the
   * ball leaves on. The `플리퍼 화살` skill has to be drafted first: at zero
   * stacks a swing only launches the ball.
   */
  private releaseFlipperArrows(index: number, ball: Ball): void {
    const interval = flipperArrowInterval(this.mods.flipperArrowSkill)
    if (!Number.isFinite(interval)) return
    if (this.flipperArrowCd[index] > 0) return
    const speed = Math.hypot(ball.vx, ball.vy)
    if (speed < 1) return
    const tip = this.flippers[index].tip
    const tuning = arrowTuning(this.mods)
    const angle = Math.atan2(ball.vy, ball.vx)
    if (
      !this.releaseArrows(
        tip.x,
        tip.y,
        'flipper',
        tuning.count,
        tuning.damage,
        tuning.pierce,
        angle,
      )
    )
      return
    this.flipperArrowCd[index] = interval
  }

  /**
   * A ball that hits stone looses a volley from the point of impact, along the
   * direction it bounces away on. Needs the `벽면 화살` skill.
   */
  private releaseWallArrows(ball: Ball, x: number, y: number, impact: number): void {
    const interval = wallArrowInterval(this.mods.wallArrowSkill)
    if (!Number.isFinite(interval)) return
    // A ball resting against a wall must not drip arrows: only a real hit counts.
    if (impact < 90) return
    if (this.wallArrowCd > 0) return
    const speed = Math.hypot(ball.vx, ball.vy)
    if (speed < 1) return
    const tuning = arrowTuning(this.mods)
    const angle = Math.atan2(ball.vy, ball.vx)
    if (!this.releaseArrows(x, y, 'wall', tuning.count, tuning.damage, tuning.pierce, angle))
      return
    this.wallArrowCd = interval
  }

  private updateArrows(dt: number): void {
    for (const arrow of this.arrows) {
      if (arrow.life <= 0) continue
      arrow.life -= dt
      arrow.trail.push({ x: arrow.x, y: arrow.y })
      if (arrow.trail.length > 5) arrow.trail.shift()
      arrow.x += arrow.vx * dt
      arrow.y += arrow.vy * dt
      if (
        arrow.x < PLAY.left - 20 ||
        arrow.x > PLAY.right + 20 ||
        arrow.y < PLAY.top - 20 ||
        arrow.y > H + 20
      ) {
        arrow.life = 0
        continue
      }
      const speed = Math.hypot(arrow.vx, arrow.vy) || 1
      for (const monster of this.monsters) {
        if (!monster.alive || arrow.hits.has(monster.id)) continue
        const mx = monster.x + monster.kx
        const my = monster.y + monster.ky
        const hit = circleCircle(arrow.x, arrow.y, ARROW_RADIUS, mx, my, monster.r + 2)
        if (!hit) continue
        arrow.hits.add(monster.id)
        this.hitMonster(monster, arrow.damage, arrow.vx / speed, arrow.vy / speed, ARROW_KNOCK_SPEED)
        this.burst(arrow.x, arrow.y, '#eaffff', 4, 120)
        arrow.pierce -= 1
        if (arrow.pierce < 0) {
          arrow.life = 0
          break
        }
      }
    }
    if (this.arrows.some((arrow) => arrow.life <= 0)) {
      this.arrows = this.arrows.filter((arrow) => arrow.life > 0)
    }
  }

  // ------------------------------------------------------------------ combat

  isFlaming(ball: Ball): boolean {
    return ball.fireT > 0 || this.mods.fireLevel > 0
  }

  rollDamage(ball: Ball, speed: number): number {
    const speedFactor = clamp(0.5 + speed / 1150, 0.5, 1.9)
    let damage = BALL_BASE_DAMAGE * this.mods.ballDamage * speedFactor
    if (this.isFlaming(ball)) damage *= 1 + 0.3 * Math.max(1, this.mods.fireLevel)
    return damage
  }

  hitMonster(
    monster: Monster,
    damage: number,
    nx: number,
    ny: number,
    speed: number,
    chainDepth = 0,
  ): void {
    if (!monster.alive) return
    const resist = knockbackResist(monster.type)
    monster.hp -= damage
    monster.hitFlash = 0.16
    monster.stun = Math.max(monster.stun, 0.12 * resist)
    const impulse = clamp(speed * 0.022, 0, 15) * this.mods.knockback * resist
    monster.kx += nx * impulse
    monster.ky += ny * impulse
    monster.s = Math.max(0, monster.s - 2.5 * resist)

    // White hit flash: a dot spark burst plus a ring that snaps outward. The
    // ring is what makes a hit legible on the bright lawn — the burst alone
    // disappears into the grass colour.
    this.burst(monster.x + monster.kx, monster.y + monster.ky, '#ffffff', 5, 110)
    this.burst(monster.x + monster.kx, monster.y + monster.ky, '#ffd166', 2, 70)
    this.ring(
      monster.x + monster.kx,
      monster.y + monster.ky,
      2,
      monster.type === 'boss' ? 24 : 12,
      '#ffffff',
      0.2,
    )
    this.popups.push({
      x: monster.x + monster.kx,
      y: monster.y + monster.ky - monster.r - 6,
      vy: -42,
      text: `${Math.round(damage)}`,
      color: '#ffffff',
      size: monster.type === 'boss' ? 14 : 11,
      life: 0.6,
      maxLife: 0.6,
    })

    this.combo = Math.min(999, this.combo + 1)
    this.comboTimer = 3.2
    this.score += Math.round(damage * 0.4 * (1 + this.combo * 0.05))
    this.events.push({ type: 'hit', x: monster.x, y: monster.y })

    if (this.mods.fireLevel > 0 || monster.burnT > 0) {
      monster.burnT = Math.max(monster.burnT, 2.8)
    }

    if (this.mods.chainLevel > 0 && chainDepth < 3) {
      const targets = this.monsters
        .filter((m) => m.alive && m !== monster)
        .map((m) => ({ m, d: Math.hypot(m.x - monster.x, m.y - monster.y) }))
        .filter((e) => e.d <= 210)
        .sort((a, b) => a.d - b.d)
        .slice(0, this.mods.chainLevel)
      for (const { m } of targets) {
        this.arcs.push({
          x1: monster.x,
          y1: monster.y,
          x2: m.x,
          y2: m.y,
          life: 0.22,
          maxLife: 0.22,
          color: '#9ad8ff',
        })
        this.hitMonster(m, damage * 0.45, 0, 0, 0, chainDepth + 1)
      }
    }

    if (monster.hp <= 0) this.killMonster(monster)
  }

  killMonster(monster: Monster): void {
    if (!monster.alive) return
    monster.alive = false
    this.kills += 1
    const multiplier = 1 + this.combo * 0.06
    const gain = Math.round(monster.score * multiplier)
    this.score += gain

    const isBoss = monster.type === 'boss'
    this.popups.push({
      x: monster.x,
      y: monster.y - monster.r,
      vy: -46,
      text: `+${gain}`,
      color: '#ffd166',
      size: isBoss ? 20 : 12,
      life: 0.9,
      maxLife: 0.9,
    })
    this.burst(monster.x, monster.y, MONSTER_COLOR[monster.type], isBoss ? 34 : 16, isBoss ? 260 : 170)
    this.burst(monster.x, monster.y, '#ffffff', isBoss ? 12 : 5, isBoss ? 300 : 150)
    this.ring(monster.x, monster.y, 3, isBoss ? 34 : 16, MONSTER_COLOR[monster.type], isBoss ? 0.5 : 0.28)
    if (isBoss) this.shake = Math.max(this.shake, 11)
    this.events.push({ type: 'kill', x: monster.x, y: monster.y, value: isBoss ? 1 : 0 })

    if (
      this.mods.splitLevel > 0 &&
      !isBoss &&
      this.rng.chance(0.16 * this.mods.splitLevel) &&
      this.balls.length < this.mods.maxBalls + 2
    ) {
      this.spawnTempBall(monster.x, monster.y)
    }
  }

  /**
   * Per-machine clocks: a queued follow-up shockwave (bumper Lv.3) and the
   * furnace's own flame wave (Lv.2+). Both are driven here so they keep firing
   * whether or not a ball is nearby.
   */
  private updateMachineTimers(machine: Machine, dt: number): void {
    if (machine.pulse > 0) {
      machine.pulse -= dt
      if (machine.pulse <= 0) {
        machine.pulse = 0
        this.bumperPulse(machine, true)
      }
    }
    // The ballista fires on its own clock and needs no ball at all. It is a
    // bought turret, so it is the one arrow source that still picks its target.
    if (machine.type === 'ballista') {
      if (machine.cd > 0) return
      const profile = ballistaProfile(machine.level)
      const damage =
        profile.damage * Math.pow(1 + ARROW_DAMAGE_PER_STACK, Math.max(0, this.mods.arrowPower))
      const muzzleY = machine.y - machine.r - 6
      const angle = this.aimAngleAtNearest(machine.x, muzzleY)
      // Nothing to shoot at: the tower keeps its clock at zero and tries again
      // on the next step, so it never wastes a volley into an empty lane.
      if (angle === null) return
      const fired = this.releaseArrows(
        machine.x,
        muzzleY,
        'ballista',
        profile.count,
        damage,
        profile.pierce,
        angle,
        0.18,
      )
      if (!fired) return
      machine.cd = profile.interval
      machine.flash = 1
      return
    }
    if (machine.type !== 'furnace') return
    const profile = furnaceProfile(machine.level)
    if (profile.waveEvery <= 0) return
    machine.waveT -= dt
    if (machine.waveT > 0) return
    machine.waveT = profile.waveEvery
    this.furnaceWave(machine)
  }

  /** The bumper's shockwave; Lv.3 queues a second, weaker pulse behind it. */
  private bumperShock(machine: Machine): void {
    const profile = bumperProfile(machine.level)
    this.bumperPulse(machine, false)
    if (profile.followUp > 0 && machine.pulse <= 0) machine.pulse = profile.followUp
  }

  /** One shockwave. The follow-up lands softer but reaches a little wider. */
  private bumperPulse(machine: Machine, followUp: boolean): void {
    const profile = bumperProfile(machine.level)
    const radius = (machine.r + 66) * profile.radiusScale * (followUp ? 1.05 : 1)
    const damage = 9 * profile.damageScale * (followUp ? 0.6 : 1) * this.mods.ballDamage
    const knock = 220 * profile.knockScale * this.mods.knockback
    for (const monster of this.monsters) {
      if (!monster.alive) continue
      const d = Math.hypot(monster.x - machine.x, monster.y - machine.y)
      if (d > radius) continue
      const nx = d > 1e-6 ? (monster.x - machine.x) / d : 0
      const ny = d > 1e-6 ? (monster.y - machine.y) / d : -1
      this.hitMonster(monster, damage, nx, ny, knock)
    }
    const color = followUp ? '#ffd166' : '#8ce9ff'
    const ring = followUp ? machine.r + 8 : machine.r
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      this.particles.push({
        x: machine.x + Math.cos(a) * ring,
        y: machine.y + Math.sin(a) * ring,
        vx: Math.cos(a) * 190,
        vy: Math.sin(a) * 190,
        life: 0.32,
        maxLife: 0.32,
        size: 2.4,
        color,
        gravity: 0,
      })
    }
  }

  /** Lv.2+ furnace: a ring of fire that clears whatever is crowding it. */
  private furnaceWave(machine: Machine): void {
    const profile = furnaceProfile(machine.level)
    if (profile.waveEvery <= 0) return
    const radius = machine.r + profile.waveRadius
    machine.flash = 1
    for (const monster of this.monsters) {
      if (!monster.alive) continue
      const d = Math.hypot(monster.x - machine.x, monster.y - machine.y)
      if (d > radius) continue
      const nx = d > 1e-6 ? (monster.x - machine.x) / d : 0
      const ny = d > 1e-6 ? (monster.y - machine.y) / d : -1
      monster.burnT = Math.max(monster.burnT, 1.6)
      this.hitMonster(monster, profile.waveDamage * this.mods.ballDamage, nx, ny, 160)
    }
    const ring = Math.round(radius)
    const sparks = machine.level >= 3 ? 20 : 14
    for (let i = 0; i < sparks; i++) {
      const a = (i / sparks) * Math.PI * 2
      this.particles.push({
        x: machine.x + Math.cos(a) * ring * 0.7,
        y: machine.y + Math.sin(a) * ring * 0.7,
        vx: Math.cos(a) * (machine.level >= 3 ? 260 : 190),
        vy: Math.sin(a) * (machine.level >= 3 ? 260 : 190) - 20,
        life: 0.34,
        maxLife: 0.34,
        size: 2.2,
        color: machine.level >= 3 ? '#ffb347' : '#ff8a3c',
        gravity: 0,
      })
    }
    this.events.push({ type: 'furnace', x: machine.x, y: machine.y })
  }

  private coilZap(machine: Machine): void {
    const profile = coilProfile(machine.level)
    const targets = this.monsters
      .filter((m) => m.alive)
      .map((m) => ({ m, d: Math.hypot(m.x - machine.x, m.y - machine.y) }))
      .filter((e) => e.d <= 220)
      .sort((a, b) => a.d - b.d)
      .slice(0, profile.targets)
    for (const { m } of targets) {
      this.arcs.push({
        x1: machine.x,
        y1: machine.y,
        x2: m.x,
        y2: m.y,
        life: 0.24,
        maxLife: 0.24,
        color: machine.level >= 3 ? '#e8e2ff' : '#9ad8ff',
      })
      this.hitMonster(m, profile.damage, 0, 0, 0)
      if (profile.stun > 0 && m.alive) m.stun = Math.max(m.stun, profile.stun)
    }
  }

  private updateMonsters(dt: number): void {
    for (const monster of this.monsters) {
      if (!monster.alive) continue
      monster.hitFlash = Math.max(0, monster.hitFlash - dt)
      monster.stun = Math.max(0, monster.stun - dt)
      monster.buffT = Math.max(0, monster.buffT - dt)
      monster.wobble += dt * (monster.type === 'scout' ? 12 : 6)

      // A wizard plants its aura on its own clock, buffing every ally in reach
      // (itself included) so the pack presses the gate faster under it.
      if (monster.type === 'goblin_wizard') {
        monster.castT -= dt
        monster.castAnim = Math.max(0, monster.castAnim - dt)
        if (monster.castT <= 0) {
          monster.castT = WIZARD_CAST_INTERVAL
          monster.castAnim = WIZARD_CAST_ANIM
          this.wizardCast(monster)
        }
      }

      if (monster.burnT > 0) {
        monster.burnT = Math.max(0, monster.burnT - dt)
        monster.hp -= 7 * Math.max(1, this.mods.fireLevel) * dt
        if (monster.hp <= 0) {
          this.killMonster(monster)
          continue
        }
        if (this.rng.chance(dt * 5)) {
          this.burst(monster.x, monster.y, '#ffb347', 1, 40)
        }
      }

      for (const machine of this.machines) {
        if (machine.type !== 'furnace') continue
        const profile = furnaceProfile(machine.level)
        if (Math.hypot(monster.x - machine.x, monster.y - machine.y) <= machine.r + 22) {
          monster.hp -= profile.auraDps * dt
          if (monster.hp <= 0) {
            this.killMonster(monster)
            break
          }
        }
      }
      if (!monster.alive) continue

      const decay = Math.exp(-7 * dt)
      monster.kx *= decay
      monster.ky *= decay

      const slow = monster.stun > 0 ? 0.35 : 1
      const buff = monster.buffT > 0 ? WIZARD_BUFF_SPEED : 1
      monster.s += monster.speed * slow * buff * dt
      syncMonsterPosition(monster)

      if (monster.s >= PATH_INFO[monster.lane % PATH_INFO.length].total) {
        this.damageGate(monster.damage, monster.x, monster.y)
        monster.alive = false
        this.burst(monster.x, monster.y, '#ff5e5e', 10, 130)
      }
    }
  }

  /**
   * The wizard's aura: a purple ring drops onto the ground and every monster
   * inside it (the wizard included) walks faster for a couple of seconds.
   */
  wizardCast(wizard: Monster): void {
    for (const other of this.monsters) {
      if (!other.alive) continue
      const d = Math.hypot(other.x - wizard.x, other.y - wizard.y)
      if (d > WIZARD_AURA_RADIUS) continue
      other.buffT = Math.max(other.buffT, WIZARD_BUFF_TIME)
    }
    this.ring(wizard.x, wizard.y, 4, WIZARD_AURA_RADIUS * 0.45, '#a98bff', 0.5)
    this.ring(wizard.x, wizard.y, 3, WIZARD_AURA_RADIUS * 0.3, '#5ee7ff', 0.4)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const v = 90 + (i % 3) * 24
      this.particles.push({
        x: wizard.x + Math.cos(a) * 8,
        y: wizard.y + Math.sin(a) * 6,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 24,
        life: 0.45,
        maxLife: 0.45,
        size: 2,
        color: i % 2 === 0 ? '#c9b4ff' : '#7ff0ff',
        gravity: -40,
      })
    }
    this.events.push({ type: 'cast', x: wizard.x, y: wizard.y })
  }

  /** Queues an expanding dot ring (impact shockwaves, auras, kill bursts). */
  ring(x: number, y: number, r0: number, r1: number, color: string, life = 0.26): void {
    this.shockwaves.push({ x, y, r0, r1, life, maxLife: life, color })
    if (this.shockwaves.length > 48) this.shockwaves.splice(0, this.shockwaves.length - 48)
  }

  damageGate(amount: number, x: number, y: number): void {
    this.gate.hp = Math.max(0, this.gate.hp - amount)
    this.gate.flash = 1
    this.shake = Math.max(this.shake, Math.min(13, 4 + amount * 0.35))
    this.popups.push({
      x,
      y: y - 12,
      vy: -34,
      text: `-${amount}`,
      color: '#ff6b7a',
      size: 13,
      life: 0.9,
      maxLife: 0.9,
    })
    this.events.push({ type: 'gateHit', x, y, value: amount })
    if (this.gate.hp <= 0) this.events.push({ type: 'gateDown' })
  }

  repairGate(amount: number): void {
    this.gate.hp = Math.min(this.gate.maxHp, this.gate.hp + amount)
  }

  // ----------------------------------------------------------------- effects

  burst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = this.rng.range(0, Math.PI * 2)
      const v = this.rng.range(speed * 0.35, speed)
      const life = this.rng.range(0.24, 0.6)
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 30,
        life,
        maxLife: life,
        size: this.rng.range(1.4, 3.4),
        color,
        gravity: 420,
      })
    }
    if (this.particles.length > 420) this.particles.splice(0, this.particles.length - 420)
  }

  private updateEffects(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt
      p.vy += p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 1 - 1.6 * dt
    }
    this.particles = this.particles.filter((p) => p.life > 0)

    for (const popup of this.popups) {
      popup.life -= dt
      popup.y += popup.vy * dt
      popup.vy *= 1 - 1.4 * dt
    }
    this.popups = this.popups.filter((p) => p.life > 0)

    for (const arc of this.arcs) arc.life -= dt
    this.arcs = this.arcs.filter((a) => a.life > 0)

    for (const slash of this.slashes) slash.life -= dt
    this.slashes = this.slashes.filter((s) => s.life > 0)

    for (const wave of this.shockwaves) wave.life -= dt
    this.shockwaves = this.shockwaves.filter((w) => w.life > 0)
  }

  drainEvents(): GameEvent[] {
    if (this.events.length === 0) return []
    const out = this.events
    this.events = []
    return out
  }

  get activeBalls(): number {
    return this.balls.length
  }

  get gateRatio(): number {
    return this.gate.hp / this.gate.maxHp
  }
}
