import {
  combatTime,
  fallProgress,
  isCharge,
  launchProgress,
  RUN_SECONDS,
  STRIKE_CONTACT,
} from '../core/combat.ts'
import type { Hero, Enemy } from '../core/combat.ts'
import { enemies, strideLength } from '../data/cabinet.ts'

type OriginalFoe = 'punk' | 'mite' | 'captain'
export const originalFoe = (id: string): id is OriginalFoe =>
  id === 'punk' || id === 'mite' || id === 'captain'

// The painted street sheets have four rows of combat poses followed by twelve walking drawings.
const walkStart = 16
const stepBreaks = [0.09, 0.18, 0.385, 0.55, 0.7, 0.9]
function originalWalkFrame(id: 'fuse' | 'volt' | 'brick', distance: number) {
  const steps = (2 * distance) / strideLength[id]
  const half = Math.floor(steps) % 2
  const pose = stepBreaks.findIndex((end) => steps % 1 < end)
  return (half * 6 + (pose === -1 ? 6 : pose)) % 12
}
function streetWalkFrame(id: keyof typeof strideLength, distance: number) {
  return walkStart + Math.floor(((distance % strideLength[id]) / strideLength[id]) * 12)
}

const roxyStrikes = [
  [28, 29, 3, 30, 31, 0],
  [32, 33, 5, 34, 35, 1],
  [36, 37, 39, 7, 38, 0],
]
// Load, extend, connect, follow through, retract, guard.
const punches = [
  [
    ['-moves', 11],
    ['-combat', 0],
    ['', 2],
    ['-combat', 0],
    ['-moves', 11],
    ['', 0],
  ],
  [
    ['-moves', 9],
    ['-combat', 1],
    ['-moves', 10],
    ['-combat', 1],
    ['-moves', 11],
    ['', 0],
  ],
  [
    ['-moves', 9],
    ['-combat', 2],
    ['-combat', 3],
    ['-combat', 3],
    ['-combat', 1],
    ['-moves', 11],
  ],
] as const
const punchBeats = [STRIKE_CONTACT / 2, STRIKE_CONTACT, 0.55, 0.71, 0.86, Infinity]
function punchPose(run: Hero) {
  const id = run.fighter.id
  const beat = punchBeats.findIndex((end) => run.strikeProgress < end)
  const index = run.attackStep - 1
  if (id === 'roxy') return { texture: id, frame: roxyStrikes[index][beat] }
  const [suffix, frame] = punches[index][beat]
  return { texture: id + suffix, frame }
}

export function recoilFrame(run: Hero) {
  if (!run.knockedDown || run.fallTime < 0.085) return 0
  if (run.fallTime < combatTime.fallContact) return 1
  return run.player.hp && run.player.hurt <= combatTime.rise ? 3 : 2
}

// Eight beats from wind-up to recovery. Hold the silhouette at the peak of the effect.
const specials = {
  fuse: { texture: 'fuse-combat', poses: [2, 3, 3, 3, 3, 3, 1, 0] },
  volt: { texture: 'volt-moves', poses: [5, 6, 6, 6, 6, 7, 3, 4] },
  brick: { texture: 'brick-combat', poses: [3, 2, 7, 7, 7, 7, 7, 2] },
  roxy: { texture: 'roxy', poses: [14, 7, 7, 7, 7, 7, 12, 1] },
}
function sequence(poses: number[], progress: number) {
  return poses[Math.min(poses.length - 1, Math.max(0, Math.floor(progress * poses.length)))]
}

function airFrame(run: Hero) {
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

export function weaponProgress(run: Hero) {
  if (run.throwTime) return run.throwTime / combatTime.throwDuration
  return run.specialFlash ? 1 - run.specialFlash / combatTime.specialFlash : run.strikeProgress
}

// Bend, launch, tuck, descend, land, chamber, extend and retract.
const armedAir = [12, 16, 13, 16, 12, 13, 14, 13]
const armedSteps = [8, 17, 9, 18, 10, 17, 11, 18]

export function fighterPose(run: Hero) {
  const id = run.fighter.id
  if (run.player.hurt) {
    if (run.weapon) return { texture: id + '-weapon', frame: 15 }
    const frame = recoilFrame(run)
    return id === 'roxy' ? { texture: id, frame: 8 + frame } : { texture: id + '-combat', frame: 4 + frame }
  }
  if (run.crouchTime) {
    const t = run.crouchTime
    return { texture: id + '-weapon', frame: t < 0.07 ? 4 : t < 0.14 ? 5 : t < combatTime.crouchRise ? 6 : 7 }
  }
  if (run.throwTime) {
    const t = weaponProgress(run)
    return { texture: id + '-weapon', frame: t < STRIKE_CONTACT ? 1 : t < 0.65 ? 2 : 3 }
  }
  if (run.weapon || run.swingWeapon) {
    let frame = 0
    if (run.jumpTime) frame = armedAir[airFrame(run)]
    else if (run.swingTime || run.specialFlash) {
      const t = weaponProgress(run)
      frame = t < STRIKE_CONTACT ? 1 : t < 0.56 ? 2 : t < 0.82 ? 3 : 0
    } else if (run.walkDistance) {
      frame = sequence(armedSteps, (run.walkDistance % strideLength[id]) / strideLength[id])
    }
    return { texture: id + '-weapon', frame }
  }
  const airSpecial = run.specialFlash && run.kickAge < 0 && (id === 'volt' || id === 'fuse')
  if (run.jumpTime > 0 && !airSpecial) return { texture: id + '-moves', frame: airFrame(run) }
  if (run.swingTime > 0) return punchPose(run)
  if (run.specialFlash) {
    const { texture, poses } = specials[id]
    return { texture, frame: sequence(poses, 1 - run.specialFlash / combatTime.specialFlash) }
  }
  if (id === 'roxy') {
    const frame = run.walkDistance
      ? streetWalkFrame(id, run.walkDistance)
      : Math.floor((RUN_SECONDS - run.remaining) / 0.46) % 2
    return { texture: id, frame }
  }
  if (run.walkDistance > 0) return { texture: id + '-walk', frame: originalWalkFrame(id, run.walkDistance) }
  return { texture: id, frame: 0 }
}

export function launchHeight(foe: Enemy) {
  if (!foe.launch) return 0
  const t = launchProgress(foe)
  return foe.launch.height * 4 * t * (1 - t)
}

export function waspHeight(foe: Enemy, seconds: number) {
  if (foe.down) {
    if (foe.hp && foe.down < 0.18) return 24 * (1 - foe.down / 0.18)
    return 24 * (1 - launchProgress(foe) ** 2)
  }
  if (foe.action && !foe.shot) return 24 - 15 * Math.sin((foe.action / combatTime.enemyStrike) * Math.PI)
  return 24 + Math.sin(seconds * 7 + foe.id) * 2
}

const fallRow = { punk: 0, mite: 4, captain: 8 }
export function enemyPose(foe: Enemy, seconds: number) {
  const kind = foe.kind
  if (kind === 'hound' || kind === 'wasp') {
    let frame = 0
    if (foe.down || !foe.hp) {
      const falling = fallProgress(foe) < 0.4
      frame = falling || (foe.hp && foe.down < 0.18) ? 6 : 7
    } else if (foe.hurt) frame = 6
    else if (kind === 'wasp' && !foe.shot && (foe.windup || foe.action)) frame = foe.windup ? 0 : 2
    else if (foe.windup) frame = 4
    else if (foe.lunge || foe.action) frame = 5
    else if (kind === 'wasp') frame = Math.floor(seconds * 17 + foe.id) % 4
    else if (foe.walkDistance) frame = Math.floor(foe.walkDistance / 22) % 4
    return { texture: kind, frame }
  }
  if (foe.down > 0 || foe.hp <= 0) {
    const alive = foe.hp > 0
    const elapsed = fallProgress(foe)
    const pose = elapsed < 0.15 ? 0 : elapsed < 0.4 ? 1 : alive && elapsed > 0.73 ? 3 : 2
    return originalFoe(kind)
      ? { texture: 'knockdowns', frame: fallRow[kind] + pose }
      : { texture: kind, frame: 8 + pose }
  }
  if (foe.pickupTime) {
    const t = foe.pickupTime
    return { texture: kind + '-weapon', frame: t < 0.12 ? 8 : t < combatTime.enemyGrab + 0.05 ? 9 : 10 }
  }
  // Keep the throwing arm extended through release, even after the weapon is airborne.
  if (!foe.hurt && (foe.weapon || (foe.shot === 'weapon' && foe.action))) {
    let frame = 0
    if (foe.windup) frame = foe.shot === 'weapon' && foe.windup < 0.06 ? 2 : 1
    else if (foe.action) frame = foe.action > 0.135 ? 2 : 3
    else if (foe.walkDistance) frame = 4 + (Math.floor(foe.walkDistance / 18) % 4)
    return { texture: kind + '-weapon', frame }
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
    if (foe.windup > 0) return { texture: kind, frame: foe.windup > foe.windupTotal * 0.84 ? 1 : load }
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
