import { validTag, type Tag } from '../ranking/board.ts'
import { fighters } from '../data/cabinet.ts'
import { difficulties, type Difficulty } from '../data/difficulty.ts'
import { validFrames, validInput } from './sync.ts'

export type Lineup = { selected: number; partner: number; difficulty: Difficulty }
export type Message =
  | ({ type: 'welcome' | 'start' } & Lineup)
  | { type: 'pick'; fighter: number }
  | { type: 'difficulty'; level: Difficulty }
  | { type: 'ready' | 'pause'; value: boolean }
  | { type: 'tag'; player: Tag }
  | { type: 'ranked' }
  | { type: 'input'; move: number }
  | { type: 'ticks'; frames: number[] }
  | { type: 'retry' | 'loaded' | 'ping' | 'full' | 'leave' }

const fighter = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < fighters.length
const difficulty = (d: unknown) => difficulties.some((level) => d === level)

export function isMessage(data: unknown): data is Message {
  if (!data || typeof data !== 'object') return false
  const msg = data as Record<string, unknown>
  switch (msg.type) {
    case 'welcome':
    case 'start':
      return fighter(msg.selected) && fighter(msg.partner) && difficulty(msg.difficulty)
    case 'pick':
      return fighter(msg.fighter)
    case 'difficulty':
      return difficulty(msg.level)
    case 'ready':
    case 'pause':
      return typeof msg.value === 'boolean'
    case 'ticks':
      return validFrames(msg.frames)
    case 'input':
      return validInput(msg.move)
    case 'tag':
      return validTag(msg.player)
    case 'ranked':
    case 'retry':
    case 'loaded':
    case 'ping':
    case 'full':
    case 'leave':
      return true
    default:
      return false
  }
}

export const inviteCode = (hash: string) => /^#join=([a-f0-9]{32})$/.exec(hash)?.[1]
export function newCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(
    '',
  )
}
