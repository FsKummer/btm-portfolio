import type { Difficulty } from '../data/difficulty'
import { newCode } from '../online/protocol'
import { validId, validName, type Board, type Mode, type Submission } from './board'

// Keep the solo identity separate from the team identifier shared with the host.
const memory = new Map<string, string>()
function get(key: string) {
  try {
    return memory.get(key) ?? localStorage.getItem('bitrot-brawl.rank.' + key) ?? ''
  } catch {
    return memory.get(key) ?? ''
  }
}

function save(key: string, value: string) {
  memory.set(key, value)
  try {
    localStorage.setItem('bitrot-brawl.rank.' + key, value)
  } catch {
    // Private sessions can still participate until the tab closes.
  }
}

export function playerId(mode: Mode | 'partner') {
  const id = get(mode)
  if (validId(id)) return id
  const fresh = newCode()
  save(mode, fresh)
  return fresh
}

export function nickname(index: number) {
  const value = get('name' + index)
  return validName(value) ? value : ''
}
export function remember(names: string[]) {
  names.forEach((name, index) => save('name' + index, name))
}

export async function loadBoard(mode: Mode, difficulty: Difficulty, signal: AbortSignal): Promise<Board> {
  const query = new URLSearchParams({ mode, difficulty })
  const response = await fetch('/api/ranking?' + query, {
    headers: { 'X-Player': playerId(mode) },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (!response.ok) throw new Error('Leaderboard unavailable')
  const data = await response.json()
  if (!Array.isArray(data?.top)) throw new Error('Invalid leaderboard')
  return data
}

export async function submit(result: Submission) {
  try {
    const response = await fetch('/api/ranking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
      signal: AbortSignal.timeout(12000),
    })
    if (response.status === 429) return 'limit'
    if ([409, 422].includes(response.status)) return 'invalid'
    if (response.ok && (await response.json()).saved === true) return 'posted'
  } catch {
    // The run and the local high score remain available for a retry.
  }
  return 'offline'
}
