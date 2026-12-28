import { neutral, type Combat, type Controls } from '../core/combat.ts'

// Both machines step the exact same inputs, including the host's rounded analog axes.
// An ordered WebRTC channel lets us send the moves instead of streaming the canvas.
const tick = 1 / 60
const range = 2 ** 20
const axis = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 127) + 127
export function encode(input: Controls) {
  return (
    axis(input.x) |
    (axis(input.y) << 8) |
    (Number(input.strike) << 16) |
    (Number(input.jump) << 17) |
    (Number(input.special) << 18) |
    (Number(input.throw) << 19)
  )
}

export function decode(value: number): Controls {
  return {
    x: ((value & 255) - 127) / 127,
    y: (((value >> 8) & 255) - 127) / 127,
    strike: !!(value & (1 << 16)),
    jump: !!(value & (1 << 17)),
    special: !!(value & (1 << 18)),
    throw: !!(value & (1 << 19)),
  }
}

export const validInput = (n: unknown): n is number =>
  typeof n === 'number' &&
  Number.isInteger(n) &&
  n >= 0 &&
  n < range &&
  (n & 255) !== 255 &&
  ((n >> 8) & 255) !== 255

export const validFrames = (frames: unknown): frames is number[] =>
  Array.isArray(frames) &&
  frames.length > 0 &&
  frames.length <= 10 &&
  frames.every((n) => typeof n === 'number' && validInput(Math.floor(n / range)) && validInput(n % range))

function step(run: Combat, frame: number) {
  run.step(tick, decode(Math.floor(frame / range)), decode(frame % range))
}

export class FightSync {
  private elapsed = 0
  private sent = encode(neutral)
  private current = encode(neutral)
  private pending: number[] = []

  // Preserve short button taps if a press and release arrive in one render frame.
  // Motion samples with the same buttons can safely replace each other.
  input(move: number) {
    const last = this.pending.at(-1)
    if (last !== undefined && last >> 16 === move >> 16) this.pending.pop()
    if (this.pending.length >= 10) this.pending.shift()
    this.pending.push(move)
  }

  host(run: Combat, seconds: number, sample: () => Controls, localPartner?: () => Controls) {
    this.elapsed += Math.min(0.16, seconds)
    const frames: number[] = []
    if (this.elapsed < tick) return frames
    const first = encode(sample()) * range
    if (localPartner) this.current = encode(localPartner())
    while (this.elapsed >= tick && run.outcome === 'playing') {
      this.elapsed -= tick
      this.current = this.pending.shift() ?? this.current
      const frame = first + this.current
      step(run, frame)
      frames.push(frame)
    }
    return frames
  }

  guest(input: Controls) {
    const move = encode(input)
    if (this.sent === move) return
    this.sent = move
    return move
  }

  replay(run: Combat, frames: number[]) {
    for (const frame of frames) step(run, frame)
  }
}
