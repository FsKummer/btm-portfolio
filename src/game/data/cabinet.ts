export type FighterId = 'fuse' | 'volt' | 'brick' | 'roxy'
export type Foe = 'punk' | 'mite' | 'rex' | 'bruiser' | 'captain'
export type ActorKind = FighterId | Foe

export const fighters = [
  {
    id: 'fuse',
    name: 'Fuse',
    fullName: 'Axel Reyes',
    style: 'Street boxer',
    color: '#ff7352',
    power: 3,
    speed: 3,
    hp: 112,
    damage: 11,
    pace: 140,
    strikeRecovery: 0.36,
    special: 'Crossfire',
  },
  {
    id: 'volt',
    name: 'Volt',
    fullName: 'June Park',
    style: 'Kickboxer',
    color: '#72e8db',
    power: 2,
    speed: 5,
    hp: 100,
    damage: 9,
    pace: 170,
    strikeRecovery: 0.29,
    special: 'Short Circuit',
  },
  {
    id: 'brick',
    name: 'Brick',
    fullName: 'Mac Costa',
    style: 'Dockside bruiser',
    color: '#ffc664',
    power: 5,
    speed: 2,
    hp: 136,
    damage: 15,
    pace: 116,
    strikeRecovery: 0.46,
    special: 'Pile Driver',
  },
  {
    id: 'roxy',
    name: 'Roxy',
    fullName: 'Roxy',
    style: 'Punk striker',
    color: '#ff70ae',
    power: 3,
    speed: 4,
    hp: 106,
    damage: 10,
    pace: 148,
    strikeRecovery: 0.32,
    special: 'Rapid Punches',
  },
] as const

export const enemies = {
  punk: { name: 'Wirepunk', hp: 44, damage: 7, speed: 72, points: 200 },
  mite: { name: 'Glitch Mite', hp: 33, damage: 6, speed: 95, points: 150 },
  rex: { name: 'REX', hp: 41, damage: 7, speed: 78, points: 225 },
  bruiser: { name: 'Bruiser', hp: 55, damage: 9, speed: 63, points: 300 },
  captain: { name: 'Captain Crashtooth', hp: 285, damage: 14, speed: 64, points: 2500 },
} as const

type Wave = { at: number; foes: Foe[] }
type District = { name: string; art: string; width: number; waves: Wave[] }

export const districts: District[] = [
  {
    name: 'Voltage Row',
    art: 'voltage-row',
    width: 1400,
    waves: [
      { at: 140, foes: ['punk', 'rex'] },
      { at: 566, foes: ['mite', 'punk', 'mite'] },
      { at: 1010, foes: ['rex', 'punk', 'mite'] },
    ],
  },
  {
    name: 'Rustwater Docks',
    art: 'rustwater-docks',
    width: 1420,
    waves: [
      { at: 150, foes: ['bruiser', 'mite', 'punk'] },
      { at: 570, foes: ['rex', 'mite', 'punk'] },
      { at: 1020, foes: ['mite', 'bruiser', 'mite', 'rex'] },
    ],
  },
  {
    name: 'The Mainframe',
    art: 'mainframe',
    width: 1040,
    waves: [
      { at: 150, foes: ['bruiser', 'mite'] },
      { at: 545, foes: ['captain'] },
    ],
  },
]

export const portfolio = {
  name: 'Felipe Kummer',
  role: 'Software engineer · Former LNG nautical officer',
  cv: '/assets/docs/Felipe_Kummer_CV_2026_v2.pdf',
  email: 'felipe.s.kummer@gmail.com',
  linkedin: 'https://linkedin.com/in/felipe-kummer-dev',
  github: 'https://github.com/FsKummer',
}
