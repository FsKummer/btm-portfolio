import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, combatTime, getUpTime, LANE_TOP, neutral } from '../src/game/core/combat.ts'
import { districts, fighters } from '../src/game/data/cabinet.ts'
import { enemyPose, fighterPose } from '../src/game/systems/fighterAnimation.ts'

const dt = 1 / 60

test('each fighter plays all twelve walk poses at the same ground distances on a stick or keyboard', () => {
  for (const { id } of fighters) {
    const keyboard = new Combat(id),
      stick = new Combat(id),
      frames = new Set()
    for (let i = 0; i < 58; i++) {
      keyboard.step(0.02, { ...neutral, x: 1 })
      stick.step(0.04, { ...neutral, x: 0.5 })
      const pose = fighterPose(keyboard)
      assert.equal(pose.texture, id === 'roxy' ? id : id + '-walk')
      assert.deepEqual(fighterPose(stick), pose)
      frames.add(pose.frame - (id === 'roxy' ? 16 : 0))
    }
    assert.deepEqual(
      [...frames],
      Array.from({ length: 12 }, (_, i) => i),
    )
  }
})

test('lane travel advances the gait, walls count only unblocked travel, stopping returns to guard', () => {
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

function street(id, stage = 0) {
  const run = new Combat(id)
  run.stage = stage
  run.player.x = run.district.waves[0].at
  run.step(dt, neutral)
  return run
}

test('a whiff only makes a swing, and the grounded combo changes its impact on the third strike', () => {
  const run = street('fuse')
  run.drainEffects()
  const target = run.foes[0]
  for (let swing = 0; swing < 3; swing++) {
    Object.assign(target, { x: run.player.x + (swing === 0 ? 180 : 44), y: run.player.y, cooldown: 2 })
    run.step(dt, { ...neutral, strike: true })
    for (let i = 0; i < 29; i++) run.step(dt, neutral)
    const effects = run.drainEffects()
    assert.equal(effects.filter((e) => e.type === 'swing').length, 1)
    assert.deepEqual(
      effects.filter((e) => e.type === 'hit').map((e) => e.impact),
      [[], ['punch'], ['heavy']][swing],
    )
  }
})

for (const { id } of fighters) {
  test(id + ' jumps through takeoff, tuck, descent and landing without attacking', () => {
    const run = new Combat(id),
      poses = new Set()
    run.step(dt, { ...neutral, jump: true })
    assert.equal(run.jumpHeight, 0)
    while (run.jumpTime > 0) {
      assert.equal(fighterPose(run).texture, id + '-moves')
      poses.add(fighterPose(run).frame)
      run.step(dt, { ...neutral, x: 1 })
      if (run.jumpTime) assert.equal(run.walkDistance, 0)
    }
    assert.deepEqual([...poses], [0, 1, 2, 3, 4])
    assert.equal(run.jumpHeight, 0)
  })
  test(id + ' can press Strike in flight to knock a surviving enemy down once and see it get up', () => {
    const run = street(id),
      foe = run.foes[0]
    Object.assign(foe, { x: run.player.x + 45, y: run.player.y, cooldown: 3 })
    const hp = foe.hp,
      heroHp = run.player.hp,
      poses = new Set(),
      falls = new Set()
    run.step(dt, { ...neutral, jump: true })
    for (let i = 0; i < 14; i++) run.step(dt, neutral)
    for (let i = 0; i < 90; i++) {
      // Release after the button press. The boot stays active through the jump.
      run.step(dt, { ...neutral, strike: i === 0 })
      if (run.jumpTime) poses.add(fighterPose(run).frame)
      if (foe.down > 0) falls.add(enemyPose(foe, 0).frame)
    }
    assert.ok(poses.has(5) && poses.has(6) && poses.has(7))
    assert.equal(foe.hp, hp - Math.round(run.fighter.damage * 1.75))
    assert.equal(run.player.hp, heroHp)
    assert.deepEqual([...falls], [0, 1, 2, 3])
    assert.equal(foe.down, 0)
    assert.ok(run.foes.includes(foe))
    const effects = run.drainEffects()
    assert.deepEqual(
      effects.filter((e) => e.type === 'hit').map((e) => e.impact),
      ['kick'],
    )
    assert.equal(effects.filter((e) => e.type === 'fall').length, 1)
    assert.equal(effects.filter((e) => e.type === 'land').length, 1)
  })
}

test('a late jump kick can hit in front, while foes behind or in another lane stay on their feet', () => {
  const run = street('volt')
  const foe = run.foes[0],
    other = run.foes[1]
  const behind = { ...foe, id: 90 }
  run.foes.push(behind)
  run.step(dt, { ...neutral, jump: true })
  while (run.jumpTime > combatTime.landing + 0.056) run.step(dt, neutral)
  for (const [f, x, y] of [
    [foe, 46, 0],
    [other, 46, -55],
    [behind, -48, 0],
  ])
    Object.assign(f, { x: run.player.x + x, y: run.player.y + y, cooldown: 3 })
  run.step(dt, { ...neutral, strike: true, x: 1 })
  assert.equal(fighterPose(run).frame, 6)
  assert.ok(foe.down > 0)
  assert.equal(other.down, 0)
  assert.equal(behind.down, 0)
})

test('a kick can interrupt a boss charge; a surviving boss recovers without awarding a knockout', () => {
  const run = new Combat('brick')
  run.stage = 1
  run.wave = districts[1].waves.length - 1
  run.player.x = run.district.waves[run.wave].at
  run.step(dt, neutral)
  const foe = run.boss
  Object.assign(foe, { x: run.player.x + 46, y: run.player.y, windup: 0.5 })
  run.step(dt, { ...neutral, jump: true })
  for (let i = 0; i < 14; i++) run.step(dt, { ...neutral, strike: true })
  assert.ok(foe.down > 0 && foe.down <= getUpTime('marcos'))
  assert.equal(foe.windup, 0)
  assert.equal(foe.lunge, 0)
  assert.equal(run.gate, true)
  assert.equal(
    run.drainEffects().some((e) => e.type === 'ko'),
    false,
  )
})

test('street rivals telegraph their impact and show a painted prone frame on defeat', () => {
  for (const [kind, stage] of [
    ['rex', 0],
    ['bruiser', 1],
  ]) {
    const foe = street('roxy', stage).foes.find((f) => f.kind === kind)
    foe.walkDistance = 30
    assert.ok(enemyPose(foe, 0).frame > 16)
    foe.turns = 1
    foe.windup = combatTime.enemyWindup / 2
    assert.deepEqual(enemyPose(foe, 0), { texture: kind, frame: 2 })
    foe.windup = 0
    foe.action = combatTime.enemyStrike
    assert.equal(enemyPose(foe, 0).frame, 3)
    foe.hp = 0
    foe.down = 0
    assert.equal(enemyPose(foe, 0).frame, 10)
  }
})

test('the boot clears a low mite at the apex and connects on descent', () => {
  const run = street('fuse', 1)
  const foe = run.foes.find((f) => f.kind === 'mite')
  run.step(dt, { ...neutral, jump: true })
  while (run.jumpTime > 0.48) run.step(dt, neutral)
  Object.assign(foe, { x: run.player.x + 49, y: run.player.y, cooldown: 3 })
  run.step(dt, { ...neutral, strike: true })
  for (let i = 0; i < 7; i++) run.step(dt, neutral)
  assert.equal(fighterPose(run).frame, 6)
  assert.equal(foe.hp, foe.maxHp)
  while (run.jumpTime > combatTime.landing && !foe.down) run.step(dt, neutral)
  assert.ok(foe.down > 0)
  assert.equal(fighterPose(run).frame, 6)
})

test('the foreman telegraphs a lane charge and a jumpable slam, with different contact poses', () => {
  const run = new Combat('fuse')
  run.stage = 1
  run.wave = districts[1].waves.length - 1
  run.player.x = run.district.waves[run.wave].at
  run.step(dt, neutral)
  const foe = run.boss
  Object.assign(foe, { x: run.player.x + 116, y: run.player.y, cooldown: 0 })
  run.step(dt, neutral)
  assert.ok(foe.windup > 0 && !foe.sweep)
  for (let i = 0; i < 15; i++) run.step(dt, neutral)
  assert.equal(enemyPose(foe, 0).frame, 28)
  while (foe.windup > 0) run.step(dt, neutral)
  assert.equal(run.player.hp, run.player.maxHp)
  assert.equal(enemyPose(foe, 0).frame, 29)
  while (foe.lunge > 0) run.step(dt, neutral)
  assert.ok(run.player.hp < run.player.maxHp)
  const health = run.player.hp
  Object.assign(foe, { x: run.player.x + 42, y: run.player.y, cooldown: 0, action: 0 })
  run.step(dt, neutral)
  assert.ok(foe.windup > 0 && foe.sweep)
  while (foe.windup > 0.3) run.step(dt, neutral)
  assert.equal(enemyPose(foe, 0).frame, 30)
  run.step(dt, { ...neutral, jump: true })
  while (foe.windup > 0) run.step(dt, neutral)
  assert.equal(enemyPose(foe, 0).frame, 31)
  assert.ok(run.jumpHeight > 18)
  assert.equal(run.player.hp, health)
})
