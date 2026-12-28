import { districtStarts } from './cabinet.ts'
import type { Foe } from './cabinet.ts'
import type { Difficulty } from './difficulty.ts'

export const foods = {
  apple: { frame: 4, hp: 14 },
  burger: { frame: 5, hp: 24 },
  chicken: { frame: 6, hp: 32 },
  ramen: { frame: 7, hp: 40 },
}
export const weapons = {
  bat: {
    frame: 8,
    name: 'Bat',
    uses: 6,
    reach: 116,
    power: 1.9,
    push: 24,
    recovery: 0.065,
    throwSpeed: 545,
    windup: 0.61,
    bonus: 2,
  },
  pipe: {
    frame: 9,
    name: 'Pipe',
    uses: 5,
    reach: 127,
    power: 2.3,
    push: 14,
    recovery: 0.1,
    throwSpeed: 490,
    windup: 0.69,
    bonus: 3,
  },
}
export type Weapon = keyof typeof weapons
export type Equipment = { kind: Weapon; uses: number }
export type ThrownWeapon = Equipment & {
  thrower: 'player' | Foe
  slot?: number
  x: number
  y: number
  face: number
  height: number
  lift: number
  age: number
  deflected: boolean
}
export type Pickup = Weapon | keyof typeof foods
export type Container = 'crate' | 'barrel'
export type StreetItem = {
  x: number
  y: number
  kind: Container | 'drop'
  content: Pickup
  hp: number
  flash: number
  uses?: number
  enemyDelay?: number
}
export const isWeapon = (item: Pickup): item is Weapon => item === 'bat' || item === 'pipe'

export const weaponUsers = ['punk', 'rex', 'bruiser', 'rebel'] as const
export function canWield(kind: Foe): kind is (typeof weaponUsers)[number] {
  return weaponUsers.some((user) => user === kind)
}

// Select carriers by encounter, independent of spawn IDs so retries get the same loadout.
export function crewWeapons(kinds: Foe[], stage: number, wave: number, backup: boolean, level: Difficulty) {
  const loadout: (Weapon | undefined)[] = []
  const beat = stage + wave + Number(backup)
  if (level === 'easy' && (backup || wave % 2)) return loadout
  if (level === 'normal' && (backup || beat % 3 === 2)) return loadout
  if (level === 'hard' && backup && beat % 2 === 0) return loadout
  let armed = 0
  for (let i = kinds.length - 1; i >= 0; i--) {
    if (!canWield(kinds[i])) continue
    loadout[i] = (beat + armed) % 2 ? 'bat' : 'pipe'
    if (++armed === (level === 'extreme' && kinds.length >= 4 ? 2 : 1)) break
  }
  return loadout
}

// Local street coordinates. Keep supplies in reach of the locked arenas, including both bosses.
const supplies: [number, number, Container, Pickup][][] = [
  [
    [275, 265, 'crate', 'bat'],
    [467, 228, 'barrel', 'apple'],
    [815, 296, 'crate', 'burger'],
    [1130, 238, 'barrel', 'pipe'],
    [1650, 286, 'crate', 'chicken'],
    [1970, 231, 'barrel', 'bat'],
  ],
  [
    [295, 244, 'barrel', 'pipe'],
    [716, 290, 'crate', 'burger'],
    [1085, 227, 'barrel', 'apple'],
    [1320, 267, 'crate', 'bat'],
    [1750, 296, 'barrel', 'ramen'],
    [2080, 233, 'crate', 'pipe'],
  ],
  [
    [312, 282, 'crate', 'bat'],
    [735, 228, 'barrel', 'chicken'],
    [950, 285, 'crate', 'apple'],
    [1230, 251, 'barrel', 'pipe'],
    [1600, 293, 'crate', 'burger'],
    [1825, 230, 'barrel', 'bat'],
    [2150, 276, 'crate', 'ramen'],
  ],
  [
    [290, 261, 'barrel', 'pipe'],
    [698, 292, 'crate', 'chicken'],
    [890, 226, 'barrel', 'bat'],
    [1090, 270, 'crate', 'burger'],
    [1305, 238, 'barrel', 'pipe'],
    [1615, 292, 'crate', 'ramen'],
  ],
]

export function streetItems(stage: number): StreetItem[] {
  return supplies[stage].map(([x, y, kind, content]) => ({
    x: districtStarts[stage] + x,
    y,
    kind,
    content,
    hp: 2,
    flash: 0,
  }))
}
