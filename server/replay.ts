import { createHash } from 'node:crypto'
import { Combat, RUN_SECONDS } from '../src/game/core/combat.ts'
import { fighters } from '../src/game/data/cabinet.ts'
import { difficulties } from '../src/game/data/difficulty.ts'
import { encode, decode, validInput } from '../src/game/online/sync.ts'
import { neutral } from '../src/game/core/combat.ts'
import { maxTicks, validTag, type Entry, type Submission } from '../src/game/ranking/board.ts'

export function verify(body: unknown) {
  if (!body || typeof body !== 'object') return
  const { players, heroes, difficulty, score, won, tape } = body as Submission
  if (
    !Array.isArray(heroes) ||
    (heroes.length !== 1 && heroes.length !== 2) ||
    !heroes.every((id) => fighters.some((f) => f.id === id)) ||
    !difficulties.includes(difficulty) ||
    !Array.isArray(players) ||
    players.length !== heroes.length ||
    !players.every(validTag) ||
    !Number.isSafeInteger(score) ||
    score <= 0 ||
    typeof won !== 'boolean' ||
    !Array.isArray(tape) ||
    !tape.length ||
    tape.length % 2 ||
    tape.length > maxTicks * 2
  )
    return

  const game = new Combat(heroes[0], difficulty, heroes[1])
  const idle = encode(neutral)
  let ticks = 0
  for (let i = 0; i < tape.length; i += 2) {
    const frame = tape[i],
      count = tape[i + 1]
    if (
      !Number.isSafeInteger(frame) ||
      frame === tape[i - 2] ||
      !Number.isSafeInteger(count) ||
      count <= 0 ||
      (ticks += count) > maxTicks
    )
      return
    const first = Math.floor(frame / 2 ** 20),
      second = frame % 2 ** 20
    if (!validInput(first) || !validInput(second) || (heroes.length === 1 && second !== idle)) return
    const a = decode(first),
      b = decode(second)
    for (let j = 0; j < count; j++) {
      // More inputs after a KO mean the players continued at the checkpoint.
      if (game.outcome === 'won' || game.remaining <= 0) return
      if (game.outcome === 'lost') game.retry()
      game.step(1 / 60, a, b)
      if ((j & 63) === 0) game.drainEffects()
    }
  }
  if (game.outcome === 'playing' || (game.outcome === 'won') !== won || game.score !== score) return
  const entry: Entry = {
    names: players.map((p) => p.name),
    heroes,
    score: game.score,
    time: won ? Math.round((RUN_SECONDS - game.remaining) * 1000) : null,
  }
  const digest = createHash('sha256')
    .update(JSON.stringify([difficulty, heroes, tape]))
    .digest('hex')
  return { players: players.map((p) => p.id), difficulty, entry, digest }
}
