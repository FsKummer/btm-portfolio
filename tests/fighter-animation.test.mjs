import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, combatTime, LANE_TOP, neutral } from '../src/game/core/combat.ts'
import { districts, fighters } from '../src/game/data/cabinet.ts'
import { streetClips } from '../src/game/data/streetClips.ts'
import { enemyPose, fighterPose, streetTexture } from '../src/game/systems/fighterAnimation.ts'

test('each fighter plays all twelve walk poses at the same ground distances on a stick or keyboard', () => {
  for (const { id } of fighters) {
    const keyboard = new Combat(id)
    const stick = new Combat(id)
    const frames = new Set()
    for (let i = 0; i < 45; i++) {
      keyboard.step(0.02, { ...neutral, x: 1 })
      stick.step(0.04, { ...neutral, x: 0.5 })
      const pose = fighterPose(keyboard)
      assert.equal(pose.texture, id === 'roxy' ? streetTexture : id + '-walk')
      assert.deepEqual(fighterPose(stick), pose)
      frames.add(pose.frame - (id === 'roxy' ? streetClips.roxy.walk[0] : 0))
    }
    assert.deepEqual(
      [...frames],
      Array.from({ length: 12 }, (_, i) => i),
    )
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
  assert.deepEqual(fighterPose(run), { texture: 'volt', frame: 0 })
  for (let i = 0; i < 3; i++) run.step(0.04, { ...neutral, x: 1 })
  assert.deepEqual(fighterPose(run), { texture: 'volt', frame: 2 })
  run.step(0.04, { ...neutral, x: 1, jump: true })
  assert.equal(run.walkDistance, 0)
  assert.deepEqual(fighterPose(run), { texture: 'volt', frame: 3 })
  for (let i = 0; i < 16; i++) run.step(0.04, { ...neutral, x: 1 })
  assert.equal(fighterPose(run).texture, 'volt-walk')
  run.step(0.04, { ...neutral, x: 1, special: true })
  assert.deepEqual(fighterPose(run), { texture: 'volt', frame: 2 })
})

test('street rivals appear in encounters and reach their attack contact frame when the warning expires', () => {
  for (const [kind, stage, impact] of [
    ['rex', 0, 4],
    ['bruiser', 1, 3],
  ]) {
    const run = new Combat('roxy')
    run.stage = stage
    run.player.x = districts[stage].waves[0].at
    run.step(0.02, neutral)
    const foe = run.foes.find((f) => f.kind === kind)
    assert.ok(foe)
    const clips = streetClips[kind]
    foe.walkDistance = 30
    assert.ok(enemyPose(foe, 0).frame > clips.walk[0])
    foe.turns = 1
    foe.windup = combatTime.enemyWindup
    assert.deepEqual(enemyPose(foe, 0), { texture: streetTexture, frame: clips.jab[0] })
    foe.windup = 0
    foe.action = combatTime.enemyStrike
    assert.equal(enemyPose(foe, 0).frame, clips.jab[0] + impact)
    foe.hp = 0
    foe.down = 0
    assert.equal(enemyPose(foe, 0).frame, clips.down[0] + clips.down[1] - 1)
  }
})
