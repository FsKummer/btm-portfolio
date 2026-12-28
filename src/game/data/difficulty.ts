import { districts } from './cabinet.ts'
import type { Foe } from './cabinet.ts'

export const difficulties = ['easy', 'normal', 'hard', 'extreme'] as const
export type Difficulty = (typeof difficulties)[number]

// Speed, damage, windup and recovery are multipliers. Lead and the gap
// between attack starts are seconds. Only co-op bosses get a health bonus.
export const rules = {
  easy: {
    hint: 'Slower attacks',
    speed: 1.03,
    damage: 0.72,
    windup: 1.25,
    recovery: 1.14,
    lead: 0,
    attackGap: 0.74,
    heal: 12,
    weaponRange: 104,
    coop: { extraFoes: 1, extraBackup: 0, bossHpBonus: 25, bossRecovery: 1 },
  },
  normal: {
    hint: 'Flanking attacks',
    speed: 1.36,
    damage: 1,
    windup: 0.89,
    recovery: 0.88,
    lead: 0.08,
    attackGap: 0.37,
    heal: 7,
    weaponRange: 160,
    coop: { extraFoes: 1, extraBackup: 1, bossHpBonus: 50, bossRecovery: 0.92 },
  },
  hard: {
    hint: 'Landing traps',
    speed: 1.55,
    damage: 1.1,
    windup: 0.79,
    recovery: 0.74,
    lead: 0.16,
    attackGap: 0.25,
    heal: 6,
    weaponRange: 212,
    coop: { extraFoes: 1, extraBackup: 2, bossHpBonus: 75, bossRecovery: 0.86 },
  },
  extreme: {
    hint: 'Relentless pursuit',
    speed: 1.78,
    damage: 1.2,
    windup: 0.7,
    recovery: 0.6,
    lead: 0.22,
    attackGap: 0.15,
    heal: 5,
    weaponRange: 260,
    coop: { extraFoes: 2, extraBackup: 2, bossHpBonus: 100, bossRecovery: 0.8 },
  },
} as const

// Vary the initial crew while retaining each district's backup encounters.
const reserves: Foe[] = ['mite', 'rex', 'hound', 'punk', 'rebel', 'switch']
const maxCrew = 6
function campaign(difficulty: Exclude<Difficulty, 'normal'>) {
  return districts.map((district, stage) => ({
    ...district,
    waves: district.waves.map((wave, index) => {
      if (difficulty === 'easy') {
        const count = stage === 0 && index === 0 ? 1 : 2
        return { ...wave, foes: wave.foes.slice(0, count), backup: wave.backup?.slice(0, 2) }
      }
      const reserve = (stage * 2 + index) % reserves.length
      const foes = [...wave.foes, reserves[reserve]]
      if (difficulty === 'extreme') {
        const support =
          index % 2 === 0 && !foes.includes('wasp') ? 'wasp' : reserves[(reserve + 2) % reserves.length]
        foes.push(support)
      }
      return { ...wave, foes }
    }),
  }))
}

export const campaigns = {
  easy: campaign('easy'),
  normal: districts,
  hard: campaign('hard'),
  extreme: campaign('extreme'),
}

// Keep the authored rivals first. Rotate through the reserves so each encounter
// has a reproducible mix, without duplicating bosses or adding more ranged fire.
function reinforce(crew: Foe[], extra: number, offset: number) {
  const result = [...crew]
  const size = Math.min(maxCrew, crew.length + extra)
  for (let i = 0; i < reserves.length && result.length < size; i++) {
    const kind = reserves[(offset + i) % reserves.length]
    if (!result.includes(kind)) result.push(kind)
  }
  return result
}

function coopCampaign(difficulty: Difficulty) {
  const { extraFoes, extraBackup } = rules[difficulty].coop
  return campaigns[difficulty].map((district, stage) => ({
    ...district,
    waves: district.waves.map((wave, index) => {
      const offset = stage * 2 + index
      // Send help in a second group when the opening crew already fills the street.
      const backup = wave.backup ?? (wave.foes.length === maxCrew && extraBackup ? [] : undefined)
      return {
        ...wave,
        foes: reinforce(wave.foes, extraFoes, offset),
        backup: backup && reinforce(backup, extraBackup, offset + 3),
      }
    }),
  }))
}

const coopCampaigns = {
  easy: coopCampaign('easy'),
  normal: coopCampaign('normal'),
  hard: coopCampaign('hard'),
  extreme: coopCampaign('extreme'),
}

type Mode = 'solo' | 'coop'
export function campaignFor(difficulty: Difficulty, mode: Mode) {
  return mode === 'coop' ? coopCampaigns[difficulty] : campaigns[difficulty]
}

export function enemyCount(difficulty: Difficulty, mode: Mode = 'solo') {
  return campaignFor(difficulty, mode).reduce(
    (count, district) =>
      district.waves.reduce((n, wave) => n + wave.foes.length + (wave.backup?.length ?? 0), count),
    0,
  )
}
