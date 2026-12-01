export type MachineType = 'bumper' | 'coil' | 'furnace' | 'accelerator'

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
}

export const MACHINE_LABEL: Record<MachineType, string> = {
  bumper: '범퍼',
  coil: '번개 코일',
  furnace: '화염 화로',
  accelerator: '가속 게이트',
}

export const MACHINE_DESC: Record<MachineType, string> = {
  bumper: '공이 부딪히면 튕겨 나가며 주변 몬스터를 충격파로 밀어낸다.',
  coil: '공이 닿으면 근처 몬스터 최대 3마리에게 연쇄 번개를 내린다.',
  furnace: '지나가는 공에 화염을 부여하고, 범위 안 몬스터를 계속 태운다.',
  accelerator: '공이 통과하면 속도를 끌어올려 타격 피해를 키운다.',
}

export const MACHINE_RADIUS: Record<MachineType, number> = {
  bumper: 24,
  coil: 20,
  furnace: 22,
  accelerator: 20,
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
    r: MACHINE_RADIUS[type] + (level - 1) * 2,
    level,
    cd: 0,
    flash: 0,
    phase: Math.random() * Math.PI * 2,
  }
}
