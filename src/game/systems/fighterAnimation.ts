import { combatTime, getUpTime, isCharge, RUN_SECONDS, windupTime } from '../core/combat.ts'
import type { Combat, Enemy } from '../core/combat.ts'
import type { FighterId, Foe } from '../data/cabinet.ts'
import { enemies } from '../data/cabinet.ts'

type OriginalFoe = 'punk' | 'mite' | 'captain'
export const originalFoe = (id: string): id is OriginalFoe => id === 'punk' || id === 'mite' || id === 'captain'

// The painted street sheets have four rows of combat poses followed by twelve walking drawings.
const walkStart = 16
const strideLength = {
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
const stepBreaks = [0.075, 0.15, 0.385, 0.55, 0.7, 0.9]
function originalWalkFrame(id: 'fuse' | 'volt' | 'brick', distance: number) {
  const steps = (2 * distance) / strideLength[id]
  const half = Math.floor(steps) % 2
  const pose = stepBreaks.findIndex((end) => steps % 1 < end)
  return (half * 6 + (pose === -1 ? 6 : pose)) % 12
}
function streetWalkFrame(id: Exclude<FighterId | Foe, OriginalFoe>, distance: number) {
  return walkStart + Math.floor(((distance % strideLength[id]) / strideLength[id]) * 12)
}

const roxyStrikes = [
  [28, 29, 3, 30, 31, 0],
  [32, 33, 5, 34, 35, 1],
  [36, 37, 38, 39, 7, 0],
]
const rapidPunches = [12, 40, 13, 41, 42, 14, 43, 15]
function sequence(poses: number[], progress: number) {
  return poses[Math.min(poses.length - 1, Math.max(0, Math.floor(progress * poses.length)))]
}

function airFrame(run: Combat) {
  const elapsed = combatTime.jump - run.jumpTime
  if (elapsed < combatTime.takeoff) return 0
  if (run.jumpTime <= combatTime.landing) return 4
  if (run.kickAge >= 0) {
    if (run.kickAge < combatTime.kickChamber) return 5
    return run.retractingKick ? 7 : 6
  }
  if (elapsed < 0.24) return 1
  return run.jumpTime > 0.28 ? 2 : 3
}

export function fighterPose(run: Combat) {
  const id = run.fighter.id
  if (run.jumpTime > 0) return { texture: id + '-moves', frame: airFrame(run) }
  if (id === 'roxy') {
    let frame: number
    if (run.specialFlash > 0) frame = sequence(rapidPunches, 1 - run.specialFlash / combatTime.specialFlash)
    else if (run.swingTime > 0)
      frame = sequence(roxyStrikes[run.attackStep - 1], 1 - run.swingTime / combatTime.strike)
    else if (run.player.hurt > 0) frame = 8
    else if (run.walkDistance > 0) frame = streetWalkFrame(id, run.walkDistance)
    else frame = Math.floor((RUN_SECONDS - run.remaining) / 0.46) % 2
    return { texture: id, frame }
  }
  if (run.specialFlash > 0) return { texture: id, frame: 2 }
  if (run.swingTime > 0) {
    const elapsed = combatTime.strike - run.swingTime
    if (run.attackStep === 3) {
      const frame = elapsed < combatTime.strikeContact ? 9 : elapsed < 0.2 ? 10 : 11
      return { texture: id + '-moves', frame }
    }
    if (elapsed > 0.22) return { texture: id, frame: 0 }
    if (elapsed < combatTime.strikeContact)
      return run.attackStep === 2 ? { texture: id + '-moves', frame: 8 } : { texture: id, frame: 0 }
    return run.attackStep === 1 ? { texture: id, frame: 2 } : { texture: id + '-moves', frame: 10 }
  }
  if (run.walkDistance > 0) return { texture: id + '-walk', frame: originalWalkFrame(id, run.walkDistance) }
  return { texture: id, frame: 0 }
}

const fallRow = { punk: 0, mite: 4, captain: 8 }
export function enemyPose(foe: Enemy, seconds: number) {
  const kind = foe.kind
  if (foe.down > 0 || foe.hp <= 0) {
    const alive = foe.hp > 0
    const elapsed = 1 - foe.down / (alive ? getUpTime(kind) : combatTime.knockdown)
    const pose = elapsed < 0.15 ? 0 : elapsed < 0.4 ? 1 : alive && elapsed > 0.73 ? 3 : 2
    return originalFoe(kind)
      ? { texture: 'knockdowns', frame: fallRow[kind] + pose }
      : { texture: kind, frame: 8 + pose }
  }
  if (originalFoe(kind)) {
    if (foe.hurt > 0) return { texture: kind, frame: 3 }
    if (foe.action > 0 || foe.lunge > 0) return { texture: kind, frame: 2 }
    const phase = (foe.walkDistance / enemies[kind].speed) * 12
    return { texture: kind, frame: foe.walkDistance && Math.sin(phase) > -0.3 ? 1 : 0 }
  }
  if (foe.hurt > 0 && !(kind === 'marcos' && (foe.windup || foe.lunge || foe.action)))
    return { texture: kind, frame: 8 }
  if (foe.windup > 0 || foe.action > 0 || foe.lunge > 0) {
    let load: number, hit: number
    if (kind === 'marcos') [load, hit] = foe.sweep ? [30, 31] : [28, 29]
    else if (isCharge(foe)) [load, hit] = [12, 13]
    else if (kind === 'rebel' && foe.turns % 3 === 0) [load, hit] = [14, 15]
    else if (kind === 'switch' || foe.turns % 3 === 0) [load, hit] = [4, 5]
    else if (foe.turns % 2 === 0) [load, hit] = [6, 7]
    else [load, hit] = [2, 3]
    if (foe.windup > 0) return { texture: kind, frame: foe.windup > windupTime(foe) * 0.84 ? 1 : load }
    return { texture: kind, frame: foe.lunge > 0 || foe.action > 0.075 ? hit : load }
  }
  return {
    texture: kind,
    frame:
      foe.walkDistance > 0
        ? streetWalkFrame(kind, foe.walkDistance)
        : Math.floor(seconds * 2.1 + foe.id * 0.37) % 2,
  }
}
