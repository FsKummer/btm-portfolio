export type FighterId = 'fuse' | 'volt' | 'brick'
export type Foe = 'punk' | 'mite' | 'captain'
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
    special: 'Pile Driver',
  },
] as const

export const enemies = {
  punk: { name: 'Wirepunk', hp: 44, damage: 7, speed: 72, points: 200 },
  mite: { name: 'Glitch Mite', hp: 33, damage: 6, speed: 95, points: 150 },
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
      { at: 140, foes: ['punk', 'punk'] },
      { at: 566, foes: ['mite', 'punk', 'mite'] },
      { at: 1010, foes: ['punk', 'punk', 'mite'] },
    ],
  },
  {
    name: 'Rustwater Docks',
    art: 'rustwater-docks',
    width: 1420,
    waves: [
      { at: 150, foes: ['mite', 'mite', 'punk'] },
      { at: 570, foes: ['punk', 'mite', 'punk'] },
      { at: 1020, foes: ['mite', 'punk', 'mite', 'punk'] },
    ],
  },
  {
    name: 'The Mainframe',
    art: 'mainframe',
    width: 1040,
    waves: [
      { at: 150, foes: ['punk', 'mite'] },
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
