export type FighterId = 'fuse' | 'volt' | 'brick' | 'roxy'
// One full walk cycle, in unprojected ground pixels. Each half plants one foot.
export const strideLength = {
  fuse: 96,
  volt: 94,
  brick: 98,
  roxy: 84,
  rex: 72,
  bruiser: 86,
  rebel: 80,
  switch: 82,
  marcos: 96,
}
export type Foe = 'punk' | 'mite' | 'rex' | 'bruiser' | 'rebel' | 'switch' | 'marcos' | 'captain'
export type ActorKind = FighterId | Foe
export const isBoss = (kind: ActorKind) => kind === 'marcos' || kind === 'captain'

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
    pace: 128,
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
    pace: 150,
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
    pace: 106,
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
    pace: 136,
    strikeRecovery: 0.32,
    special: 'Rapid Punches',
  },
] as const

export const enemies = {
  punk: { name: 'Wirepunk', hp: 44, damage: 7, speed: 72, points: 200 },
  mite: { name: 'Glitch Mite', hp: 33, damage: 6, speed: 95, points: 150 },
  rex: { name: 'REX', hp: 41, damage: 7, speed: 78, points: 225 },
  bruiser: { name: 'Bruiser', hp: 55, damage: 9, speed: 63, points: 300 },
  rebel: { name: 'Rebel', hp: 56, damage: 8, speed: 76, points: 300 },
  switch: { name: 'Switch', hp: 47, damage: 6, speed: 86, points: 325 },
  marcos: { name: 'Foreman Marcos', hp: 225, damage: 10, speed: 63, points: 1600 },
  captain: { name: 'Captain Crashtooth', hp: 285, damage: 14, speed: 64, points: 2500 },
} as const

type Wave = { at: number; foes: Foe[]; backup?: Foe[] }
type District = { name: string; art: string; width: number; waves: Wave[] }

export const districts: District[] = [
  {
    name: 'Voltage Row',
    art: 'voltage-row',
    width: 2180,
    waves: [
      { at: 140, foes: ['punk', 'rex'] },
      { at: 525, foes: ['mite', 'punk', 'mite'] },
      { at: 935, foes: ['rebel', 'rex'], backup: ['punk', 'mite'] },
      { at: 1380, foes: ['punk', 'rebel', 'mite'] },
      { at: 1820, foes: ['rex', 'bruiser', 'punk'], backup: ['rex', 'rebel'] },
    ],
  },
  {
    name: 'Rustwater Docks',
    art: 'rustwater-docks',
    width: 2260,
    waves: [
      { at: 150, foes: ['bruiser', 'mite', 'punk'] },
      { at: 530, foes: ['switch', 'rex'], backup: ['mite', 'bruiser'] },
      { at: 970, foes: ['rebel', 'mite', 'bruiser'] },
      { at: 1400, foes: ['switch', 'rex', 'punk'], backup: ['rebel', 'bruiser', 'mite'] },
      { at: 1850, foes: ['marcos'] },
    ],
  },
  {
    name: 'Switchyard Nine',
    art: 'switchyard-nine',
    width: 2320,
    waves: [
      { at: 160, foes: ['switch', 'rebel', 'mite'] },
      { at: 580, foes: ['bruiser', 'rex', 'switch'], backup: ['switch', 'mite'] },
      { at: 1010, foes: ['mite', 'mite', 'punk', 'rebel'] },
      { at: 1460, foes: ['rebel', 'switch', 'rex'], backup: ['punk', 'bruiser'] },
      { at: 1920, foes: ['bruiser', 'switch', 'rebel', 'mite'], backup: ['rebel', 'rex', 'switch'] },
    ],
  },
  {
    name: 'The Mainframe',
    art: 'mainframe',
    width: 1790,
    waves: [
      { at: 150, foes: ['bruiser', 'mite'] },
      { at: 545, foes: ['switch', 'rebel', 'rex'], backup: ['mite', 'bruiser'] },
      { at: 960, foes: ['bruiser', 'mite', 'rebel'], backup: ['switch', 'rex', 'punk'] },
      { at: 1400, foes: ['captain'] },
    ],
  },
]

// Adjacent paintings share this strip of pavement in world space.
export const DISTRICT_OVERLAP = 96
export const districtStarts = [0]
for (let i = 1; i < districts.length; i++) {
  districtStarts.push(districtStarts[i - 1] + districts[i - 1].width - DISTRICT_OVERLAP)
}
export const streetEnd = districtStarts[districts.length - 1] + districts[districts.length - 1].width

export const portfolio = {
  name: 'Felipe Kummer',
  role: 'Software engineer · Former LNG nautical officer',
  cv: '/assets/docs/Felipe_Kummer_CV_2026_v2.pdf',
  email: 'felipe.s.kummer@gmail.com',
  linkedin: 'https://linkedin.com/in/felipe-kummer-dev',
  github: 'https://github.com/FsKummer',
}
