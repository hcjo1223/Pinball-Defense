export type MachineType = 'bumper' | 'coil' | 'furnace' | 'accelerator' | 'ballista'

/** A machine can be levelled up twice: Lv.1 (installed) -> Lv.3 (maxed). */
export const MACHINE_MAX_LEVEL = 3

export const MACHINE_ORDER: MachineType[] = [
  'bumper',
  'coil',
  'furnace',
  'accelerator',
  'ballista',
]

export interface Machine {
  id: number
  type: MachineType
  x: number
  y: number
  r: number
  level: number
  /** Re-trigger cooldown in seconds. */
  cd: number
  /** Cosmetic flash, 0..1. */
  flash: number
  /** Slow spin phase for the renderer. */
  phase: number
  /** Seconds until the queued follow-up shockwave fires (0 = none). */
  pulse: number
  /** Seconds until this machine fires its own flame wave (furnace Lv.2+). */
  waveT: number
}

export const MACHINE_LABEL: Record<MachineType, string> = {
  bumper: '범퍼',
  coil: '번개 코일',
  furnace: '화염 화로',
  accelerator: '가속 게이트',
  ballista: '석궁 포탑',
}

export const MACHINE_ICON: Record<MachineType, string> = {
  bumper: '🟠',
  coil: '⚡',
  furnace: '🔥',
  accelerator: '⏩',
  ballista: '🏹',
}

export const MACHINE_DESC: Record<MachineType, string> = {
  bumper: '공이 부딪히면 튕겨 나가며 주변 몬스터를 충격파로 밀어낸다.',
  coil: '공이 닿으면 근처 몬스터에게 연쇄 번개를 내린다.',
  furnace: '지나가는 공에 화염을 부여하고, 범위 안 몬스터를 계속 태운다.',
  accelerator: '공이 통과하면 속도를 끌어올려 타격 피해를 키운다.',
  ballista: '공과 상관없이 일정 주기마다 가장 가까운 적에게 화살을 쏜다.',
}

/** Card name a machine's Lv.2~3 upgrade goes by. */
export const MACHINE_UPGRADE_TITLE: Record<MachineType, string> = {
  bumper: '슈퍼 범퍼',
  coil: '고전압 코일',
  furnace: '지옥불 화로',
  accelerator: '하이퍼 가속기',
  ballista: '연발 석궁',
}

export const MACHINE_RADIUS: Record<MachineType, number> = {
  bumper: 24,
  coil: 20,
  furnace: 22,
  accelerator: 20,
  ballista: 21,
}

// ------------------------------------------------------------ level curves ---

/** Shrinks any level number into 1..MAX so the tables can be indexed safely. */
export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1
  return Math.min(MACHINE_MAX_LEVEL, Math.max(1, Math.round(level)))
}

export interface BumperProfile {
  /** Shockwave radius multiplier on top of `machine.r + 66`. */
  radiusScale: number
  /** Shockwave damage multiplier. */
  damageScale: number
  /** Knockback multiplier. */
  knockScale: number
  /** Seconds until a second shockwave lands (0 = single pulse). */
  followUp: number
}

/** Lv.2 strengthens the pulse; Lv.3 nearly doubles it and hits twice. */
export const BUMPER_LEVELS: BumperProfile[] = [
  { radiusScale: 1, damageScale: 1, knockScale: 1, followUp: 0 },
  { radiusScale: 1.25, damageScale: 1.5, knockScale: 1.4, followUp: 0 },
  { radiusScale: 1.25, damageScale: 2.2, knockScale: 1.8, followUp: 0.18 },
]

export function bumperProfile(level: number): BumperProfile {
  return BUMPER_LEVELS[clampLevel(level) - 1]
}

export interface CoilProfile {
  /** How many monsters one zap can chain to. */
  targets: number
  /** Damage per monster struck. */
  damage: number
  /** Seconds the struck monster is stunned (0 = no stun). */
  stun: number
}

export const COIL_LEVELS: CoilProfile[] = [
  { targets: 2, damage: 20, stun: 0 },
  { targets: 4, damage: 28, stun: 0 },
  { targets: 7, damage: 38, stun: 0.25 },
]

export function coilProfile(level: number): CoilProfile {
  return COIL_LEVELS[clampLevel(level) - 1]
}

export interface FurnaceProfile {
  /** Seconds of flame a ball picks up when it passes. */
  fireSeconds: number
  /** Seconds between self-fired flame waves (0 = none). */
  waveEvery: number
  /** Extra radius of the flame wave on top of `machine.r`. */
  waveRadius: number
  /** Damage a flame wave deals to every monster it catches. */
  waveDamage: number
  /** Damage per second the furnace's own aura burns for. */
  auraDps: number
}

export const FURNACE_LEVELS: FurnaceProfile[] = [
  { fireSeconds: 6, waveEvery: 0, waveRadius: 0, waveDamage: 0, auraDps: 12 },
  { fireSeconds: 9, waveEvery: 3, waveRadius: 70, waveDamage: 10, auraDps: 16 },
  { fireSeconds: 12, waveEvery: 2, waveRadius: 110, waveDamage: 18, auraDps: 20 },
]

export function furnaceProfile(level: number): FurnaceProfile {
  return FURNACE_LEVELS[clampLevel(level) - 1]
}

export interface AcceleratorProfile {
  /** Speed multiplier applied to a ball that passes the gate. */
  boost: number
  /** Seconds of pierce shockwave a passing ball gains (0 = none). */
  pierce: number
  /** How hard the piercing ball shoves monsters it passes through. */
  pierceKnock: number
}

export const ACCELERATOR_LEVELS: AcceleratorProfile[] = [
  { boost: 1.25, pierce: 0, pierceKnock: 0 },
  { boost: 1.45, pierce: 3, pierceKnock: 3.2 },
  { boost: 1.7, pierce: 3, pierceKnock: 5 },
]

export function acceleratorProfile(level: number): AcceleratorProfile {
  return ACCELERATOR_LEVELS[clampLevel(level) - 1]
}

export interface BallistaProfile {
  /** Seconds between volleys. */
  interval: number
  /** Damage per arrow. */
  damage: number
  /** Arrows per volley (aimed at the nearest bodies). */
  count: number
  /** Bodies an arrow passes through. */
  pierce: number
}

/**
 * The ballista fires on its own clock, so its levels spend everything on
 * cadence, damage and shots: Lv.3 lands roughly five times the arrows per
 * second of Lv.1 and the last one passes through two bodies.
 */
export const BALLISTA_LEVELS: BallistaProfile[] = [
  { interval: 2.8, damage: 18, count: 1, pierce: 0 },
  { interval: 2.0, damage: 26, count: 2, pierce: 0 },
  { interval: 1.45, damage: 36, count: 3, pierce: 1 },
]

export function ballistaProfile(level: number): BallistaProfile {
  return BALLISTA_LEVELS[clampLevel(level) - 1]
}

// --------------------------------------------------------------- levelling ---

/** Radius a machine shows at a given level (the housing grows as it is built up). */
export function machineRadius(type: MachineType, level: number): number {
  return MACHINE_RADIUS[type] + (clampLevel(level) - 1) * 2
}

/** Machines of `type` that still have a level left to gain. */
export function upgradeCandidates(machines: Machine[], type: MachineType): Machine[] {
  return machines.filter((m) => m.type === type && m.level < MACHINE_MAX_LEVEL)
}

/** True when at least one machine of `type` can still be levelled up. */
export function hasUpgradeTarget(machines: Machine[], type: MachineType): boolean {
  return upgradeCandidates(machines, type).length > 0
}

/**
 * Raises the lowest-level machine of `type` by one level. With two bumpers on
 * the field the weaker one is built up first, so a second install is never
 * stranded at Lv.1 while the first one maxes out.
 */
export function levelUpMachine(machines: Machine[], type: MachineType): Machine | null {
  const target = upgradeCandidates(machines, type).sort((a, b) => a.level - b.level)[0]
  if (!target) return null
  target.level = clampLevel(target.level + 1)
  target.r = machineRadius(type, target.level)
  target.flash = 1
  if (type === 'furnace') target.waveT = 0
  // A freshly built ballista loads and fires straight away.
  if (type === 'ballista') target.cd = 0
  return target
}

export interface MachineSynergy {
  id: string
  type: MachineType
  icon: string
  title: string
  level: number
}

/**
 * One HUD tag per machine type that has been levelled, carrying the highest
 * level reached. Lv.1 machines stay off the list so it only shows the work the
 * player put in.
 */
export function machineSynergy(machines: Machine[]): MachineSynergy[] {
  const best = new Map<MachineType, number>()
  for (const machine of machines) {
    best.set(machine.type, Math.max(best.get(machine.type) ?? 0, machine.level))
  }
  return MACHINE_ORDER.filter((type) => (best.get(type) ?? 0) >= 2).map((type) => ({
    id: `machine_${type}`,
    type,
    icon: MACHINE_ICON[type],
    title: MACHINE_LABEL[type],
    level: best.get(type)!,
  }))
}

let nextMachineId = 1

export function resetMachineIds(): void {
  nextMachineId = 1
}

export function createMachine(type: MachineType, x: number, y: number, level = 1): Machine {
  return {
    id: nextMachineId++,
    type,
    x,
    y,
    r: machineRadius(type, level),
    level: clampLevel(level),
    cd: 0,
    flash: 0,
    phase: Math.random() * Math.PI * 2,
    pulse: 0,
    waveT: 0,
  }
}
