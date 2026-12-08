import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, RUN_SECONDS, VIEW_W, neutral } from '../src/game/core/combat.ts'
import { fighters } from '../src/game/data/cabinet.ts'
import { readPad } from '../src/game/systems/gamepad.ts'

const beat = 1 / 60
function fight(run, stop) {
  let time = 0
  while (time < RUN_SECONDS && run.outcome === 'playing' && !stop()) {
    const foe = run.foes.find((f) => f.hp > 0 && Math.abs(f.x - run.player.x) < 95)
    run.step(beat, {
      ...neutral,
      x: run.gate ? 0 : 1,
      strike: true,
      special: !!foe && !run.specialTime,
      jump: !!run.boss?.sweep && run.boss.windup > 0 && run.boss.windup < 0.35,
    })
    run.drainEffects()
    time += beat
  }
  return time
}
for (const f of fighters) {
  test(f.name + ' can defeat every district and the boss within five minutes', () => {
    const run = new Combat(f.id)
    const elapsed = fight(run, () => !!run.boss)
    assert.equal(run.stage, 2)
    assert.equal(run.boss.hp, run.boss.maxHp)
    assert.equal(run.outcome, 'playing')
    const bossTime = fight(run, () => false)
    assert.equal(run.outcome, 'won')
    assert.ok(elapsed + bossTime < RUN_SECONDS)
    assert.ok(run.score >= 2500)
  })
}

test('the camera and district exit stay locked until an encounter is cleared', () => {
  const run = new Combat('fuse')
  for (let i = 0; i < 300; i++) run.step(beat, { ...neutral, x: 1 })
  assert.equal(run.gate, true)
  assert.equal(run.wave, 1)
  assert.ok(run.player.x < run.camera + VIEW_W)
  assert.equal(run.stage, 0)
})

test('a continue restores the district entry score, health and time', () => {
  const run = new Combat('brick')
  fight(run, () => run.stage === 1)
  const entryScore = run.score,
    entryTime = run.remaining
  for (let i = 0; i < 10000 && run.outcome === 'playing'; i++) run.step(beat, { ...neutral, x: run.gate ? 0 : 1 })
  assert.equal(run.reason, 'Fighter down')
  run.retry()
  assert.equal(run.stage, 1)
  assert.equal(run.score, entryScore)
  assert.equal(run.remaining, entryTime)
  assert.equal(run.player.hp, run.player.maxHp)
  assert.equal(run.foes.length, 0)
})

test('timeout ends the credit and allows a fresh five-minute run', () => {
  const run = new Combat('volt')
  for (let i = 0; i < 18010; i++) run.step(beat, neutral)
  assert.equal(run.outcome, 'lost')
  assert.equal(run.reason, 'Time ran out')
  run.retry()
  assert.equal(run.outcome, 'playing')
  assert.equal(run.remaining, RUN_SECONDS)
})

test('special and jump require a fresh press and the special recharges', () => {
  const run = new Combat('fuse')
  for (let i = 0; i < 320; i++) run.step(beat, { ...neutral, jump: true, special: true })
  assert.deepEqual(
    run.drainEffects().map((e) => e.type),
    ['jump', 'special'],
  )
  run.step(beat, neutral)
  run.step(beat, { ...neutral, special: true })
  assert.equal(run.drainEffects()[0].type, 'special')
})

test('standard gamepads and raw arcade sticks map both axes and action buttons', () => {
  const pad = (mapping, pressed, axes) => ({
    mapping,
    axes,
    buttons: Array.from({ length: 16 }, (_, i) => ({
      pressed: pressed.includes(i),
      value: pressed.includes(i) ? 1 : 0,
    })),
  })
  const standard = readPad(pad('standard', [0, 2, 12], [0.12, 0.7]))
  assert.equal(standard.x, 0)
  assert.equal(standard.y, -1)
  assert.ok(standard.jump && standard.strike && standard.confirm)
  const raw = readPad(pad('', [0, 2, 7], [-0.75, 0.46]))
  assert.ok(raw.strike && raw.special && raw.start)
  assert.equal(raw.x, -0.75)
  assert.equal(raw.y, 0.46)
})
