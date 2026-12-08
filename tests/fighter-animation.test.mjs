import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, LANE_TOP, neutral } from '../src/game/core/combat.ts'
import { fighters } from '../src/game/data/cabinet.ts'
import { fighterPose } from '../src/game/systems/fighterAnimation.ts'

test('each fighter plays the same eight poses at the same ground distances on a stick or keyboard', () => {
  for (const { id } of fighters) {
    const keyboard = new Combat(id)
    const stick = new Combat(id)
    const frames = new Set()
    for (let i = 0; i < 45; i++) {
      keyboard.step(0.02, { ...neutral, x: 1 })
      stick.step(0.04, { ...neutral, x: 0.5 })
      const pose = fighterPose(keyboard)
      assert.equal(pose.texture, id + '-walk')
      assert.deepEqual(fighterPose(stick), pose)
      frames.add(pose.frame)
    }
    assert.deepEqual([...frames], [0, 1, 2, 3, 4, 5, 6, 7])
  }
})

test('lane travel advances the gait, a wall counts only the unblocked axis, and stopping returns to guard', () => {
  const run = new Combat('fuse')
  run.step(0.04, { ...neutral, y: -1 })
  assert.ok(Math.abs(run.walkDistance - run.fighter.pace * 0.04) < 0.000001)
  run.player.y = LANE_TOP
  run.step(0.04, { ...neutral, y: -1 })
  assert.deepEqual(fighterPose(run), { texture: 'fuse', frame: 0 })
  const startX = run.player.x
  run.step(0.04, { ...neutral, x: 1, y: -1 })
  assert.equal(run.walkDistance, run.player.x - startX)
  assert.equal(fighterPose(run).texture, 'fuse-walk')
  run.step(0.04, neutral)
  assert.deepEqual(fighterPose(run), { texture: 'fuse', frame: 0 })
})

test('attacking and jumping take priority over walking, and airborne travel does not advance a stride', () => {
  const run = new Combat('volt')
  run.step(0.04, { ...neutral, x: 1, strike: true })
  assert.deepEqual(fighterPose(run), { texture: 'volt', frame: 2 })
  run.step(0.04, { ...neutral, x: 1, jump: true })
  assert.equal(run.walkDistance, 0)
  assert.deepEqual(fighterPose(run), { texture: 'volt', frame: 3 })
  for (let i = 0; i < 16; i++) run.step(0.04, { ...neutral, x: 1 })
  assert.equal(fighterPose(run).texture, 'volt-walk')
  run.step(0.04, { ...neutral, x: 1, special: true })
  assert.deepEqual(fighterPose(run), { texture: 'volt', frame: 2 })
})
