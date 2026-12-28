import type { Effect } from '../core/combat'
import type { FighterId } from '../data/cabinet'

// Milliseconds from the move's first frame, duration, low-frequency motor, high-frequency motor.
type Beat = readonly [at: number, duration: number, strong: number, weak: number]
type Pattern = readonly Beat[]
const specials: Record<FighterId, Pattern> = {
  // Rising flame, rapid lightning, ground impact at 75 ms, and three sound fronts 190 ms apart.
  fuse: [
    [0, 70, 0.28, 0.47],
    [70, 115, 0.6, 0.82],
    [185, 145, 0.94, 0.68],
    [330, 100, 0.36, 0.22],
  ],
  volt: [
    [0, 46, 0.42, 1],
    [80, 38, 0.18, 0.68],
    [150, 60, 0.58, 1],
    [255, 45, 0.15, 0.59],
  ],
  brick: [
    [0, 55, 0.26, 0.41],
    [75, 170, 1, 0.84],
    [255, 100, 0.76, 0.31],
    [385, 100, 0.41, 0.19],
  ],
  roxy: [
    [0, 105, 0.9, 0.7],
    [190, 95, 0.68, 0.53],
    [380, 85, 0.47, 0.35],
  ],
}

const swings = {
  punch: [0, 26, 0.07, 0.23],
  cross: [0, 30, 0.11, 0.32],
  heavy: [0, 40, 0.21, 0.41],
} satisfies Record<string, Beat>

const impacts = {
  punch: [0, 48, 0.26, 0.5],
  cross: [0, 60, 0.42, 0.63],
  heavy: [0, 93, 0.78, 0.84],
  kick: [0, 78, 0.56, 0.68],
  bat: [0, 85, 0.68, 0.47],
  pipe: [0, 68, 0.44, 0.88],
} satisfies Record<string, Beat>

// One impact per frame, even if a strike hits a crowd and breaks a crate.
function patternFor(effects: readonly Effect[], fighter: FighterId): Pattern | undefined {
  let swing: Beat | undefined
  let smash: Beat | undefined
  let hit: Beat | undefined
  for (const event of effects) {
    if (event.type === 'hurt') return event.down ? [[0, 165, 1, 0.84]] : [[0, 82, 0.57, 0.75]]
    if (event.type === 'fall' && event.player) return [[0, 108, 0.82, 0.28]]
    if (event.type === 'special') return specials[fighter]
    if (event.type === 'swing' && event.punch) swing = swings[event.punch]
    if (event.type === 'smash') smash = event.broken ? [0, 76, 0.55, 0.62] : [0, 45, 0.24, 0.38]
    if (event.type === 'hit' && event.impact !== 'special') {
      const beat = impacts[event.impact]
      if (event.knockout) hit = [0, beat[1] + 24, beat[2] + 0.17, beat[3] + 0.1]
      else hit ??= beat
    }
  }
  const beat = hit ?? smash ?? swing
  return beat && [beat]
}

// Some browsers expose pulse() on an array of actuators instead of vibrationActuator.
type Motor = Partial<GamepadHapticActuator> & {
  readonly effects?: readonly string[]
  pulse?: (magnitude: number, duration: number) => Promise<boolean>
}
type Pad = Gamepad & { readonly hapticActuators?: readonly Motor[] }

function effectType(motor: Motor) {
  return motor.effects?.includes('trigger-rumble') && !motor.effects.includes('dual-rumble')
    ? 'trigger-rumble'
    : 'dual-rumble'
}

export class CombatHaptics {
  private pad?: Pad
  private motor?: Motor
  private sequence?: Pattern
  private start = 0
  private next = 0
  private generation = 0

  // Browsers may return a fresh Gamepad object on every poll, even while the buttons are up.
  track(connected: readonly Gamepad[], active?: Gamepad) {
    const previous = this.pad
    if (!previous && !active) return
    const pad = active ?? connected.find((p) => p.index === previous?.index && p.id === previous.id)
    if (previous && (!pad || previous.index !== pad.index || previous.id !== pad.id)) this.stop()
    this.pad = pad
  }

  update(now: number, effects: readonly Effect[], fighter: FighterId) {
    if (!this.pad?.connected) return
    const pattern = effects.length && patternFor(effects, fighter)
    if (pattern) {
      this.sequence = pattern
      this.start = now
      this.next = 0
    }
    if (!this.sequence) return
    // Use the game clock. Skip expired beats after a slow frame instead of replaying a backlog.
    const elapsed = now - this.start
    let beat: Beat | undefined
    while (this.next < this.sequence.length && this.sequence[this.next][0] <= elapsed)
      beat = this.sequence[this.next++]
    if (this.next === this.sequence.length) this.sequence = undefined
    if (!beat || elapsed >= beat[0] + beat[1]) return
    void this.play(this.pad, beat, ++this.generation)
  }

  private async play(pad: Pad, [, duration, strongMagnitude, weakMagnitude]: Beat, generation: number) {
    const motors = new Set<Motor>([pad.vibrationActuator, ...(pad.hapticActuators ?? [])])
    for (const motor of motors) {
      if (!motor) continue
      this.motor = motor
      if (motor.playEffect) {
        try {
          const type = effectType(motor)
          const params: GamepadEffectParameters = { duration, strongMagnitude, weakMagnitude }
          if (type === 'trigger-rumble') {
            params.leftTrigger = strongMagnitude
            params.rightTrigger = weakMagnitude
          }
          await motor.playEffect(type, params)
          return
        } catch {
          // An unsupported effect can reject after a newer impact or pause.
          if (generation !== this.generation || !pad.connected) return
        }
      }
      if (motor.pulse) {
        try {
          await motor.pulse(Math.max(strongMagnitude, weakMagnitude), duration)
          return
        } catch {
          if (generation !== this.generation || !pad.connected) return
        }
      }
    }
  }

  stop() {
    this.generation++
    this.sequence = undefined
    const motor = this.motor
    this.motor = undefined
    if (!motor) return
    try {
      const reset = motor.reset
        ? motor.reset()
        : motor.pulse
          ? motor.pulse(0, 0)
          : motor.playEffect?.(effectType(motor), { duration: 0, strongMagnitude: 0, weakMagnitude: 0 })
      reset?.catch(() => {})
    } catch {
      // A controller may have been removed or the tab hidden before reset.
    }
  }
}
