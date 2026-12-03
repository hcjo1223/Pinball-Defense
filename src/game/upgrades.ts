import type { MachineType } from './machines'
import { hasUpgradeTarget, MACHINE_ICON, MACHINE_UPGRADE_TITLE } from './machines'
import type { RNG } from './rng'
import type { World } from './world'

export interface UpgradeState {
  stacks: Record<string, number>
}

export interface UpgradeCard {
  id: string
  title: string
  desc: string
  icon: string
  weight: number
  maxStacks: number
  /** Cards that need a free field slot (or another precondition) opt out here. */
  available?: (world: World) => boolean
  /**
   * Machine upgrades are already reported by the machine level tags, so they
   * stay out of the "owned upgrades" synergy list to avoid saying it twice.
   */
  synergy?: false
  /**
   * Hide the "Lv.N" next-stack hint on the card. Machine cards level a machine
   * on the field rather than stacking on the player, so a stack count would read
   * as a level that is not necessarily next.
   */
  stackLabel?: false
  apply: (world: World) => void
}

function syncBallSizes(world: World): void {
  for (const ball of world.balls) {
    ball.r = ball.ttl > 0 ? world.ballRadius * 0.85 : world.ballRadius
  }
}

function syncFlipperSizes(world: World): void {
  for (const flipper of world.flippers) flipper.lengthScale = world.mods.flipperSize
}

/**
 * Lv.2~3 cards for a machine already standing on the field. They appear only
 * while a machine of that type still has a level left, so a maxed field never
 * fills the draft with dead cards.
 */
function machineUpgradeCard(type: MachineType, desc: string, weight: number): UpgradeCard {
  return {
    id: `upgrade_${type}`,
    title: MACHINE_UPGRADE_TITLE[type],
    desc,
    icon: MACHINE_ICON[type],
    weight,
    maxStacks: 99,
    available: (world) => hasUpgradeTarget(world.machines, type),
    synergy: false,
    stackLabel: false,
    apply: (world) => {
      world.upgradeMachine(type)
    },
  }
}

const MACHINE_UPGRADE_CARDS: UpgradeCard[] = [
  machineUpgradeCard(
    'bumper',
    'Lv.2 충격파 범위 +25%·피해 1.5배. Lv.3 피해 2.2배에 2연타 충격파.',
    10,
  ),
  machineUpgradeCard(
    'coil',
    'Lv.2 번개가 4체로 늘고 피해 증가. Lv.3 7체, 맞은 적 0.25초 기절.',
    9,
  ),
  machineUpgradeCard(
    'furnace',
    'Lv.2 화염 9초 + 3초마다 화염 파동. Lv.3 12초 + 2초마다 전방위 화염 폭풍.',
    9,
  ),
  machineUpgradeCard(
    'accelerator',
    'Lv.2 가속 +45%와 3초 관통 충격파. Lv.3 가속 +70%, 관통 넉백 강화.',
    9,
  ),
  machineUpgradeCard(
    'ballista',
    'Lv.2 1.6초마다 2발·피해 증가. Lv.3 1.15초마다 3발, 화살이 2마리를 관통.',
    9,
  ),
]

export const UPGRADES: UpgradeCard[] = [
  {
    id: 'multi_ball',
    title: '추가 공',
    desc: '공이 1개 더 늘어난다. 동시에 2개 이상의 공으로 성문을 지킨다.',
    icon: '⚪',
    weight: 10,
    maxStacks: 3,
    apply: (world) => {
      world.mods.maxBalls += 1
      world.addBall()
    },
  },
  {
    id: 'power_ball',
    title: '강화 공격',
    desc: '공 타격 피해 +22%.',
    icon: '🔺',
    weight: 16,
    maxStacks: 4,
    apply: (world) => {
      world.mods.ballDamage *= 1.22
    },
  },
  {
    id: 'big_ball',
    title: '거대 공',
    desc: '공 크기 +2, 넉백 +15%. 맞추기 쉬워진다.',
    icon: '⬤',
    weight: 12,
    maxStacks: 3,
    apply: (world) => {
      world.mods.ballSize += 2
      world.mods.knockback += 0.15
      syncBallSizes(world)
    },
  },
  {
    id: 'flipper_power',
    title: '플리퍼 강화',
    desc: '플리퍼 타격력 +22%. 공이 더 세게 튕겨 오른다.',
    icon: '🦾',
    weight: 12,
    maxStacks: 4,
    apply: (world) => {
      world.mods.flipperPower += 0.22
    },
  },
  {
    id: 'flipper_size',
    title: '플리퍼 확장',
    desc: '플리퍼 길이 +10%. 공을 받아내기 쉬워진다.',
    icon: '📏',
    weight: 9,
    maxStacks: 3,
    apply: (world) => {
      world.mods.flipperSize += 0.1
      syncFlipperSizes(world)
    },
  },
  {
    id: 'fire_ball',
    title: '화염 공',
    desc: '공이 화염을 두른다. 피해 +30%, 맞은 몬스터가 계속 탄다.',
    icon: '🔥',
    weight: 11,
    maxStacks: 2,
    apply: (world) => {
      world.mods.fireLevel += 1
      for (const ball of world.balls) ball.fireT = 999
    },
  },
  {
    id: 'chain_ball',
    title: '연쇄 번개',
    desc: '명중할 때마다 근처 몬스터에게 번개가 튄다.',
    icon: '⚡',
    weight: 11,
    maxStacks: 2,
    apply: (world) => {
      world.mods.chainLevel += 1
    },
  },
  {
    id: 'split_ball',
    title: '분열 공',
    desc: '몬스터를 처치하면 일정 확률로 임시 공이 튀어나온다.',
    icon: '✨',
    weight: 9,
    maxStacks: 2,
    apply: (world) => {
      world.mods.splitLevel += 1
    },
  },
  {
    id: 'knockback',
    title: '충격 강화',
    desc: '넉백 +45%. 몬스터를 성문에서 밀어낸다.',
    icon: '💥',
    weight: 9,
    maxStacks: 2,
    apply: (world) => {
      world.mods.knockback += 0.45
    },
  },
  {
    id: 'flipper_arrow',
    title: '플리퍼 화살',
    desc: '플리퍼로 공을 차면 튕겨 나간 방향 그대로 화살이 날아간다. 2중첩이면 쿨다운 단축.',
    icon: '🦾',
    weight: 11,
    maxStacks: 2,
    apply: (world) => {
      world.mods.flipperArrowSkill += 1
    },
  },
  {
    id: 'wall_arrow',
    title: '벽면 화살',
    desc: '공이 벽·성벽에 부딪히면 튕겨 나간 방향으로 화살이 날아간다. 2중첩이면 쿨다운 단축.',
    icon: '🧱',
    weight: 10,
    maxStacks: 2,
    apply: (world) => {
      world.mods.wallArrowSkill += 1
    },
  },
  {
    id: 'arrow_volley',
    title: '다발 화살',
    desc: '플리퍼·벽면 화살과 석궁 화살이 1발씩 더 늘어난다.',
    icon: '🏹',
    weight: 10,
    maxStacks: 3,
    apply: (world) => {
      world.mods.arrowVolley += 1
    },
  },
  {
    id: 'arrow_power',
    title: '화살 강화',
    desc: '모든 화살 피해 +35%.',
    icon: '🎯',
    weight: 10,
    maxStacks: 3,
    apply: (world) => {
      world.mods.arrowPower += 1
    },
  },
  {
    id: 'arrow_pierce',
    title: '관통 화살',
    desc: '화살이 적을 뚫고 1마리 더 날아간다.',
    icon: '↗️',
    weight: 9,
    maxStacks: 2,
    apply: (world) => {
      world.mods.arrowPierce += 1
    },
  },
  {
    id: 'install_ballista',
    title: '석궁 포탑 설치',
    desc: '빈 슬롯에 석궁을 세운다. 공과 상관없이 주기적으로 가장 가까운 적에게 화살을 쏜다.',
    icon: '🏹',
    weight: 10,
    maxStacks: 2,
    available: (world) => world.freeSlotCount > 0,
    apply: (world) => {
      world.installMachine('ballista')
    },
  },
  {
    id: 'gate_repair',
    title: '성문 수리',
    desc: '성문 내구도 +30 즉시 회복.',
    icon: '🛡️',
    weight: 13,
    maxStacks: 99,
    // A full gate needs no repair, so the card stays out of the draft instead of
    // taking one of the three slots while nothing can be repaired.
    available: (world) => world.gate.hp <= world.gate.maxHp - 15,
    apply: (world) => {
      world.repairGate(30)
    },
  },
  {
    id: 'install_bumper',
    title: '범퍼 설치',
    desc: '빈 슬롯에 범퍼를 세운다. 부딪힐 때마다 주변을 충격파로 밀어낸다.',
    icon: '🟠',
    weight: 10,
    maxStacks: 4,
    available: (world) => world.freeSlotCount > 0,
    apply: (world) => {
      world.installMachine('bumper')
    },
  },
  {
    id: 'install_coil',
    title: '번개 코일 설치',
    desc: '빈 슬롯에 코일을 세운다. 공이 닿으면 근처 2마리를 감전시킨다.',
    icon: '🔌',
    weight: 9,
    maxStacks: 2,
    available: (world) => world.freeSlotCount > 0,
    apply: (world) => {
      world.installMachine('coil')
    },
  },
  {
    id: 'install_furnace',
    title: '화염 화로 설치',
    desc: '빈 슬롯에 화로를 세운다. 지나가는 공에 화염을 붙이고 범위 내 몬스터를 태운다.',
    icon: '🕯️',
    weight: 9,
    maxStacks: 2,
    available: (world) => world.freeSlotCount > 0,
    apply: (world) => {
      world.installMachine('furnace')
    },
  },
  {
    id: 'install_accelerator',
    title: '가속 게이트 설치',
    desc: '빈 슬롯에 가속 게이트를 세운다. 통과한 공의 속도와 피해가 올라간다.',
    icon: '⏩',
    weight: 9,
    maxStacks: 2,
    available: (world) => world.freeSlotCount > 0,
    apply: (world) => {
      world.installMachine('accelerator')
    },
  },
  ...MACHINE_UPGRADE_CARDS,
]

export function upgradeById(id: string): UpgradeCard | undefined {
  return UPGRADES.find((card) => card.id === id)
}

export function isAvailable(card: UpgradeCard, world: World, state: UpgradeState): boolean {
  if ((state.stacks[card.id] ?? 0) >= card.maxStacks) return false
  return card.available ? card.available(world) : true
}

/** Weighted, distinct pick of wave-clear rewards. */
export function rollUpgrades(
  world: World,
  state: UpgradeState,
  _rng: RNG,
  count = 3,
): UpgradeCard[] {
  const pool = UPGRADES.filter((card) => isAvailable(card, world, state))
  const picked: UpgradeCard[] = []
  while (picked.length < count && pool.length > 0) {
    const total = pool.reduce((sum, card) => sum + card.weight, 0)
    let roll = _rng.next() * total
    let index = pool.length - 1
    for (let i = 0; i < pool.length; i++) {
      roll -= pool[i].weight
      if (roll <= 0) {
        index = i
        break
      }
    }
    picked.push(pool[index])
    pool.splice(index, 1)
  }
  return picked
}

export function applyUpgrade(world: World, state: UpgradeState, card: UpgradeCard): void {
  card.apply(world)
  state.stacks[card.id] = (state.stacks[card.id] ?? 0) + 1
}

/** Compact summary of what the player owns, for the HUD chips. */
export function synergyList(state: UpgradeState): { id: string; icon: string; title: string; stacks: number }[] {
  return Object.entries(state.stacks)
    .filter(([, stacks]) => stacks > 0)
    .map(([id, stacks]) => {
      const card = upgradeById(id)
      return { id, icon: card?.icon ?? '•', title: card?.title ?? id, stacks, card }
    })
    .filter((entry) => entry.title !== entry.id)
    .filter((entry) => entry.card?.synergy !== false)
    .map(({ id, icon, title, stacks }) => ({ id, icon, title, stacks }))
}
