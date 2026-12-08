import { combatTime, RUN_SECONDS } from '../core/combat.ts'
import type { Combat, Enemy } from '../core/combat.ts'
import { enemies } from '../data/cabinet.ts'
import { streetClips } from '../data/streetClips.ts'

export const streetTexture = 'street-cast'
export const isStreetActor = (kind: string): kind is keyof typeof streetClips => Object.hasOwn(streetClips, kind)

type Clip = readonly [first: number, count: number]

// The source walks have twelve drawings, with opposite heel contacts six frames apart.
// Stride lengths use each fighter's planted-boot travel at the arena's display scale.
const strideLength = { fuse: 96, volt: 94, brick: 98, roxy: 84, rex: 70, bruiser: 86 }
const impactFrames = { rex: { jab: 4, kick: 3 }, bruiser: { jab: 3, kick: 2 } }
const nativeWalkFrame = (id: 'roxy' | 'rex' | 'bruiser', distance: number) =>
  Math.floor(((distance % strideLength[id]) / strideLength[id]) * 12)

// The two heel-roll drawings are close together. Switch poses as the support boot
// crosses the half-step, using the spacing measured in the original fighters' art.
const stepBreaks = [0.075, 0.15, 0.385, 0.55, 0.7, 0.9]
function originalWalkFrame(id: 'fuse' | 'volt' | 'brick', distance: number) {
  const steps = (2 * distance) / strideLength[id]
  const half = Math.floor(steps) % 2
  const pose = stepBreaks.findIndex((end) => steps % 1 < end)
  return (half * 6 + (pose === -1 ? 6 : pose)) % 12
}

function castFrame([first, count]: Clip, index: number) {
  return { texture: streetTexture, frame: first + Math.min(count - 1, Math.max(0, Math.floor(index))) }
}

function actionFrame(clip: Clip, remaining: number, duration: number) {
  return castFrame(clip, (1 - remaining / duration) * clip[1])
}

function idleFrame(clip: Clip, seconds: number, period: number) {
  return castFrame(clip, ((seconds % period) / period) * clip[1])
}

export function fighterPose(run: Combat) {
  const id = run.fighter.id
  if (id === 'roxy') {
    const clips = streetClips.roxy
    if (run.specialFlash > 0) return actionFrame(clips.special, run.specialFlash, combatTime.specialFlash)
    if (run.swingTime > 0) {
      const strike =
        run.jumpTime > 0 || run.attackStep === 3 ? clips.uppercut : run.attackStep === 2 ? clips.cross : clips.jab
      return actionFrame(strike, run.swingTime, combatTime.strike)
    }
    if (run.jumpTime > 0) return actionFrame(clips.jump, run.jumpTime, combatTime.jump)
    if (run.player.hurt > 0) return actionFrame(clips.hurt, run.player.hurt, combatTime.playerHurt)
    if (run.walkDistance > 0) return castFrame(clips.walk, nativeWalkFrame(id, run.walkDistance))
    return idleFrame(clips.idle, RUN_SECONDS - run.remaining, 1.2)
  }

  if (run.jumpTime > 0) return { texture: id, frame: 3 }
  if (run.specialFlash > 0) return { texture: id, frame: 2 }
  if (run.swingTime > 0) {
    // Roxy's jab spends its first two beats loading, extends at impact, then returns to guard.
    const beat = Math.floor((1 - run.swingTime / combatTime.strike) * 6)
    const extended = beat >= 2 && beat < 5
    return { texture: id, frame: extended ? (run.attackStep === 3 ? 3 : 2) : 0 }
  }
  if (run.walkDistance > 0) return { texture: id + '-walk', frame: originalWalkFrame(id, run.walkDistance) }
  return { texture: id, frame: 0 }
}

export function enemyPose(foe: Enemy, seconds: number) {
  const kind = foe.kind
  if (kind !== 'rex' && kind !== 'bruiser') {
    if (foe.hp === 0 || foe.hurt > 0) return { texture: kind, frame: 3 }
    if (foe.action > 0) return { texture: kind, frame: 2 }
    const phase = (foe.walkDistance / enemies[kind].speed) * 12
    return { texture: kind, frame: foe.walkDistance && Math.sin(phase) > -0.3 ? 1 : 0 }
  }

  const clips = streetClips[kind]
  if (foe.hp === 0) return actionFrame(clips.down, foe.down, combatTime.knockdown)
  if (foe.hurt > 0) return actionFrame(clips.hurt, foe.hurt, combatTime.enemyHurt)
  if (foe.windup > 0 || foe.action > 0) {
    const attack = foe.turns % 2 === 1 ? 'jab' : 'kick'
    const strike = clips[attack]
    // First fully extended drawing in the selected attack. The warning expires on this frame.
    const impact = impactFrames[kind][attack]
    if (foe.windup > 0) return castFrame(strike, (1 - foe.windup / combatTime.enemyWindup) * impact)
    return castFrame(strike, impact + (1 - foe.action / combatTime.enemyStrike) * (strike[1] - impact))
  }
  if (foe.walkDistance > 0) return castFrame(clips.walk, nativeWalkFrame(kind, foe.walkDistance))
  return idleFrame(clips.idle, seconds + foe.id * 0.13, kind === 'rex' ? 1.2 : 1)
}
