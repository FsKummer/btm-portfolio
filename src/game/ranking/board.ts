import type { FighterId } from '../data/cabinet.ts'
import type { Difficulty } from '../data/difficulty.ts'

export type Mode = 'solo' | 'coop'
export type Tag = { id: string; name: string }
export type Entry = {
  names: string[]
  heroes: FighterId[]
  score: number
  // Active game clock. Knockouts and timeouts have no completion time.
  time: number | null
}
export type Board = { top: Entry[]; personal: { rank: number; entry: Entry } | null }
export type Submission = {
  players: Tag[]
  heroes: FighterId[]
  difficulty: Difficulty
  score: number
  won: boolean
  tape: number[]
}

export const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
export const validName = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[A-Za-zÀ-ÖØ-öø-ÿ0-9][A-Za-zÀ-ÖØ-öø-ÿ0-9 _.-]{0,9}$/.test(value) &&
  value === value.trim()
export const validTag = (tag: unknown): tag is Tag => {
  const value = tag as Partial<Tag> | null
  return validId(value?.id) && validName(value?.name)
}

// Bound the server work even for a tape consisting of one long held button.
// A normal seven-minute credit uses about 26k ticks, including hit stop.
export const maxTicks = 60 * 60 * 20
export class Recording {
  tape: number[] = []
  ticks = 0
  add(frames: number[]) {
    this.ticks += frames.length
    if (this.ticks > maxTicks) return
    for (const frame of frames) {
      if (this.tape.at(-2) === frame) this.tape[this.tape.length - 1]++
      else this.tape.push(frame, 1)
    }
  }
}
