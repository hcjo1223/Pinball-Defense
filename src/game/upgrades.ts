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
    id: 'gate_repair',
    title: '성문 수리',
    desc: '성문 내구도 +30 즉시 회복.',
    icon: '🛡️',
    weight: 13,
    maxStacks: 99,
    apply: (world) => {
      world.repairGate(30)
    },
  },
  {
    id: 'install_bumper',
    title: '범퍼 설치',
    desc: '빈 슬롯에 범퍼를 세운다. 부딪힐 때마다 주변을 충격파로 밀어낸다.',
    icon: '🟠',
    weight: 8,
    maxStacks: 4,
    available: (world) => world.freeSlotCount > 0,
    apply: (world) => {
      world.installMachine('bumper')
    },
  },
  {
    id: 'install_coil',
    title: '번개 코일 설치',
    desc: '빈 슬롯에 코일을 세운다. 공이 닿으면 근처 3마리를 감전시킨다.',
    icon: '🔌',
    weight: 7,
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
    weight: 7,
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
    weight: 7,
    maxStacks: 2,
    available: (world) => world.freeSlotCount > 0,
    apply: (world) => {
      world.installMachine('accelerator')
    },
  },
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
      return { id, icon: card?.icon ?? '•', title: card?.title ?? id, stacks }
    })
    .filter((entry) => entry.title !== entry.id)
}
