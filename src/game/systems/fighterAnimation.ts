import type { Combat } from '../core/combat.ts'

// Measured from each sheet's planted boot at the game's 0.79 sprite scale.
// One stride runs from a heel strike to the next strike of the same heel.
const strideLength = { fuse: 90, volt: 94, brick: 94 }
const framesPerStride = 8

export function fighterPose(run: Combat) {
  const id = run.fighter.id
  if (run.jumpTime > 0 || (run.swingTime > 0 && run.attackStep === 3)) return { texture: id, frame: 3 }
  if (run.swingTime > 0 || run.specialFlash > 0) return { texture: id, frame: 2 }
  if (run.walkDistance === 0) return { texture: id, frame: 0 }

  const phase = (run.walkDistance % strideLength[id]) / strideLength[id]
  return { texture: id + '-walk', frame: Math.floor(phase * framesPerStride) }
}
