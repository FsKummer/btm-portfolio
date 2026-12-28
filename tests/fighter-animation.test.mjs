import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, combatTime, getUpTime, LANE_TOP, neutral, VIEW_W } from '../src/game/core/combat.ts'
import { districts, districtStarts, fighters } from '../src/game/data/cabinet.ts'
import { enemyPose, fighterPose, launchHeight } from '../src/game/systems/fighterAnimation.ts'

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

function street(id, stage = 0, wave = 0) {
  const run = new Combat(id)
  run.stage = stage
  run.wave = wave
  run.camera = districtStarts[stage]
  run.player.x += run.camera
  while (!run.gate && run.outcome === 'playing') run.step(dt, { ...neutral, x: 1 })
  run.drainEffects()
  return run
}

test('each special winds up, holds its signature pose at impact and returns to guard', () => {
  const poses = {
    fuse: ['fuse-combat', 3],
    volt: ['volt-moves', 6],
    brick: ['brick-combat', 7],
    roxy: ['roxy', 7],
  }
  for (const { id } of fighters) {
    const run = new Combat(id)
    run.step(dt, { ...neutral, special: true })
    const start = fighterPose(run)
    for (let i = 0; i < 9; i++) run.step(dt, neutral)
    const [texture, frame] = poses[id]
    assert.deepEqual(fighterPose(run), { texture, frame })
    assert.notDeepEqual(fighterPose(run), start)
    for (let i = 0; i < 14; i++) run.step(dt, neutral)
    assert.equal(fighterPose(run).texture, id)
    assert.equal(run.specialFlash, 0)
    assert.equal(run.drainEffects().filter((e) => e.type === 'special').length, 1)
  }
})

test('Fuse and Volt can cast in midair while armed specials keep the weapon grip', () => {
  for (const { id } of fighters) {
    const run = new Combat(id)
    const aerial = id === 'fuse' || id === 'volt'
    if (aerial) {
      run.step(dt, { ...neutral, jump: true })
      for (let i = 0; i < 11; i++) run.step(dt, neutral)
      run.step(dt, { ...neutral, special: true })
      for (let i = 0; i < 8; i++) run.step(dt, neutral)
      assert.ok(run.jumpHeight > 0)
      assert.equal(fighterPose(run).frame, id === 'fuse' ? 3 : 6)
    }
    const armed = new Combat(id)
    armed.weapon = { kind: 'pipe', uses: 2 }
    armed.step(dt, { ...neutral, special: true })
    for (let i = 0; i < 21; i++) {
      assert.equal(fighterPose(armed).texture, id + '-weapon')
      armed.step(dt, neutral)
    }
    assert.equal(armed.weapon.uses, 2)
  }
})

for (const hero of ['fuse', 'volt', 'brick']) {
  test(
    hero +
      ' drops nearby enemies and their weapons, including on a knockout, without hitting outside the blast',
    () => {
      const run = street(hero)
      const [left, right] = run.foes
      const center = run.camera + VIEW_W / 2
      run.player.x = center
      const y = run.player.y
      Object.assign(left, { x: center - 70, y, hp: 1, weapon: 'bat', weaponUses: 3 })
      Object.assign(right, {
        x: center + 70,
        y,
        hp: 100,
        weapon: 'pipe',
        weaponUses: 4,
        windup: 0.01,
        shot: 'weapon',
      })
      const distant = { ...right, id: 90, x: center + 180, windup: 0.3 }
      const prone = { ...right, id: 91, x: center - 40, down: 0.6, weapon: undefined, windup: 0 }
      run.foes.push(distant, prone)
      run.step(dt, { ...neutral, special: true })
      assert.equal(left.hp, 0)
      assert.equal(right.hp, 100 - Math.round(2.5 * run.fighter.damage))
      assert.equal(left.reaction, hero)
      assert.equal(right.reaction, hero)
      assert.ok(left.down > 0 && right.down > 0)
      assert.equal(right.windup, 0)
      assert.equal(run.thrown.length, 0)
      assert.equal(distant.down, 0)
      assert.equal(distant.hp, 100)
      assert.equal(distant.weapon, 'pipe')
      assert.equal(prone.hp, 100)
      assert.equal(prone.reaction, undefined)
      assert.deepEqual(
        run.items.filter((item) => item.kind === 'drop').map((item) => item.uses),
        [3, 4],
      )
      run.foes = [left, right]
      if (hero === 'fuse') assert.ok(launchHeight(left) > 0)
      else assert.equal(launchHeight(left), 0)
      let peak = 0
      for (let i = 0; i < 35; i++) {
        run.step(dt, neutral)
        if (hero === 'volt' && i < 8) assert.equal(right.x, center + 70)
        peak = Math.max(peak, launchHeight(right))
      }
      assert.equal(launchHeight(right), 0)
      assert.ok(left.x < center - 70 && right.x > center + 70)
      if (hero === 'brick') {
        assert.ok(peak > 90)
        assert.ok(right.x > center + 190 && left.x < center - 190)
      } else assert.ok(peak > 0 && peak < 30)
      assert.deepEqual(
        run
          .drainEffects()
          .filter((e) => e.type === 'fall')
          .map((e) => e.x),
        [left.x, right.x],
      )
      for (let i = 0; i < 31; i++) run.step(dt, neutral)
      assert.deepEqual(run.foes, [right])
      assert.equal(right.reaction, undefined)
      assert.equal(right.down, 0)
      assert.ok(!run.drainEffects().some((e) => e.type === 'fall'))
    },
  )
}

test('a quake interrupts the boss at the wall and still lifts him without sending him offscreen', () => {
  const run = street('brick', 1, districts[1].waves.length - 1)
  const boss = run.boss
  const wall = run.camera + VIEW_W - 52
  Object.assign(boss, { x: wall - 10, y: run.player.y, sweep: true, windup: 0.01 })
  run.player.x = wall - 75
  run.step(dt, { ...neutral, special: true })
  assert.equal(boss.sweep, false)
  for (let i = 0; i < 16; i++) run.step(dt, neutral)
  assert.ok(launchHeight(boss) > 50 && launchHeight(boss) < 60)
  for (let i = 0; i < 15; i++) run.step(dt, neutral)
  assert.equal(boss.x, wall)
  assert.equal(launchHeight(boss), 0)
  assert.ok(boss.down > 0)
})

test('Sonic Boom launches both ways, disarms a distant rival and lands once per target', () => {
  const run = street('roxy')
  const [left, right] = run.foes
  const center = run.camera + VIEW_W / 2
  run.player.x = center
  Object.assign(left, { x: center - 55, hp: 1, y: run.player.y })
  Object.assign(right, { x: center + 210, weapon: 'pipe', weaponUses: 3, windup: 0.03, shot: 'weapon' })
  run.step(dt, { ...neutral, special: true })
  assert.equal(left.hp, 0)
  assert.equal(right.hp, right.maxHp)
  assert.equal(right.weapon, undefined)
  assert.equal(right.windup, 0)
  assert.equal(run.thrown.length, 0)
  assert.deepEqual(
    run.items.filter((item) => item.kind === 'drop').map((item) => item.uses),
    [3],
  )
  for (let i = 0; i < 8; i++) run.step(dt, neutral)
  assert.ok(left.x < center - 55 && right.x > center + 210)
  assert.ok(launchHeight(left) > 50 && launchHeight(right) > 50)
  for (let i = 0; i < 20; i++) run.step(dt, neutral)
  assert.ok(right.x < run.camera + VIEW_W && right.down > 0)
  assert.equal(launchHeight(left) + launchHeight(right), 0)
  assert.equal(left.launch, undefined)
  assert.equal(right.launch, undefined)
  const landings = run.drainEffects().filter((e) => e.type === 'fall')
  assert.deepEqual(
    landings.map((e) => e.x),
    [left.x, right.x],
  )
  for (let i = 0; i < 36; i++) run.step(dt, neutral)
  assert.equal(right.down, 0)
  assert.deepEqual(run.foes, [right])
  assert.ok(!run.drainEffects().some((e) => e.type === 'fall'))
})

test('Sonic Boom interrupts a boss slam without relaunching an enemy already down', () => {
  const run = street('roxy', 1, districts[1].waves.length - 1)
  const boss = run.boss
  Object.assign(boss, { x: run.player.x + 90, y: run.player.y, sweep: true, windup: 0.05 })
  const prone = { ...boss, kind: 'hound', id: 60, down: 0.3, sweep: false, windup: 0 }
  run.foes.push(prone)
  run.step(dt, { ...neutral, special: true })
  assert.equal(boss.sweep, false)
  assert.ok(launchHeight(boss) > 0)
  assert.equal(launchHeight(prone), 0)
  assert.equal(prone.hp, prone.maxHp)
  for (let i = 0; i < 20; i++) run.step(dt, neutral)
  assert.equal(launchHeight(boss), 0)
  assert.equal(boss.braced, true)
})

test('a missed jab has a punch effort but no hit reaction, then the cross and uppercut connect', () => {
  const run = street('fuse')
  run.drainEffects()
  const target = run.foes[0]
  for (let swing = 0; swing < 3; swing++) {
    Object.assign(target, { x: run.player.x + (swing === 0 ? 180 : 44), y: run.player.y, cooldown: 2 })
    run.step(dt, { ...neutral, strike: true })
    for (let i = 0; i < 29; i++) run.step(dt, neutral)
    const effects = run.drainEffects()
    assert.deepEqual(
      effects.filter((e) => e.type === 'swing').map((e) => e.punch),
      [['punch', 'cross', 'heavy'][swing]],
    )
    assert.deepEqual(
      effects.filter((e) => e.type === 'hit').map((e) => e.impact),
      [[], ['cross'], ['heavy']][swing],
    )
  }
})

test('only bare-handed punches carry a vocal effort, including when a weapon breaks on contact', () => {
  for (const action of ['kick', 'weapon', 'throw']) {
    const run = street('volt')
    Object.assign(run.foes[0], { x: run.player.x + 46, y: run.player.y, cooldown: 2 })
    if (action !== 'kick') run.weapon = { kind: 'bat', uses: 1 }
    run.step(dt, {
      ...neutral,
      jump: action === 'kick',
      strike: action !== 'throw',
      throw: action === 'throw',
    })
    for (let i = 0; i < 17; i++) run.step(dt, neutral)
    const swings = run.drainEffects().filter((e) => e.type === 'swing')
    assert.deepEqual(
      swings.map((e) => e.punch),
      [undefined],
      action,
    )
    if (action === 'weapon') assert.equal(run.weapon, undefined)
  }
})

test('a crowd hit records each enemy and whether it survived before the effects are played', () => {
  const run = street('brick')
  const [punk, rex] = run.foes
  Object.assign(punk, { x: run.player.x + 46, y: run.player.y, hp: 1 })
  Object.assign(rex, { x: run.player.x + 58, y: run.player.y })
  run.step(dt, { ...neutral, special: true })
  const effects = run.drainEffects()
  const hits = effects.filter((e) => e.type === 'hit')
  assert.deepEqual(
    hits.map((e) => [e.foe, e.knockout]),
    [
      ['punk', true],
      ['rex', false],
    ],
  )
  assert.equal(effects.filter((e) => e.type === 'ko').length, 1)
  assert.equal(
    effects.some((e) => e.type === 'swing'),
    false,
  )
})

test('holding Strike connects on the jab, cross and uppercut drawings in under a second', () => {
  // At 60 Hz, the extra recovery between punches should leave the first contact unchanged.
  const firstContact = { fuse: 4, volt: 3, brick: 5, roxy: 4 }
  for (const { id } of fighters) {
    const run = street(id)
    const target = run.foes[0]
    run.foes = [target]
    Object.assign(target, { hp: 120, x: run.player.x + 44, y: run.player.y, cooldown: 2 })
    const hits = [],
      swings = [],
      drawings = new Set()
    for (let frame = 0; frame < 60; frame++) {
      run.step(dt, { ...neutral, strike: true })
      assert.ok(run.swingTime > 0)
      const pose = fighterPose(run)
      drawings.add(pose.texture + '/' + pose.frame)
      for (const event of run.drainEffects()) {
        if (event.type === 'swing') swings.push(frame)
        if (event.type === 'hit') {
          hits.push(event.impact)
          if (hits.length === 1) assert.equal(frame, firstContact[id])
          const expected =
            id === 'roxy'
              ? [
                  [id, 3],
                  [id, 5],
                  [id, 39],
                ]
              : [
                  [id, 2],
                  [id + '-moves', 10],
                  [id + '-combat', 3],
                ]
          assert.deepEqual([pose.texture, pose.frame], expected[hits.length - 1])
          assert.ok(frame - swings.at(-1) <= (hits.length === 3 ? 6 : 5))
        }
      }
      if (swings.length === 4) break
    }
    assert.deepEqual(hits, ['punch', 'cross', 'heavy'])
    assert.equal(swings.length, 4)
    assert.equal(swings[0], 0)
    assert.ok(swings[3] * dt >= 0.65 && swings[3] * dt < 1)
    assert.ok(drawings.size >= 8)
  }
})

test('a fast double tap queues one follow-up and a pause starts a fresh jab', () => {
  for (const { id } of fighters) {
    const run = new Combat(id)
    for (let i = 0; i < 70; i++) run.step(dt, { ...neutral, strike: i === 0 || i === 3 })
    assert.equal(run.drainEffects().filter((e) => e.type === 'swing').length, 2)
    assert.equal(run.attackStep, 2)
    run.step(dt, { ...neutral, strike: true })
    assert.equal(run.attackStep, 1)
  }
})

test('a nearer flanker does not steal the combo until the player turns', () => {
  const run = street('fuse')
  const [front, flank] = run.foes
  Object.assign(front, { x: run.player.x + 48, y: run.player.y, cooldown: 2 })
  Object.assign(flank, { x: run.player.x - 26, y: run.player.y - 39, cooldown: 2 })
  run.step(dt, { ...neutral, strike: true })
  assert.equal(run.player.face, 1)
  flank.y = run.player.y
  for (let i = 0; i < 15; i++) run.step(dt, { ...neutral, strike: true })
  assert.equal(run.attackStep, 2)
  assert.equal(run.player.face, 1)
  for (let i = 0; i < 15; i++) run.step(dt, { ...neutral, x: -1, strike: true })
  assert.equal(run.attackStep, 3)
  assert.equal(run.player.face, -1)
})

function incoming(run, side = 1, heavy = false) {
  const attacker = run.foes[0]
  run.foes = [attacker]
  Object.assign(attacker, {
    x: run.player.x + side * 42,
    y: run.player.y,
    face: -side,
    windup: dt,
    turns: 1,
    kind: heavy ? 'hound' : 'punk',
  })
  return attacker
}

test('each hero reacts once to damage and never to a blocked follow-up', () => {
  for (const { id } of fighters) {
    for (const heavy of [false, true]) {
      const run = street(id)
      incoming(run, 1, heavy)
      for (let i = 0; i < 2; i++) run.step(dt, neutral)
      const hp = run.player.hp
      assert.ok(hp < run.player.maxHp)
      incoming(run, 1)
      for (let i = 0; i < 5; i++) run.step(dt, neutral)
      assert.equal(run.player.hp, hp)
      assert.deepEqual(
        run
          .drainEffects()
          .filter((e) => e.type === 'hurt')
          .map((e) => e.down),
        [heavy],
      )
    }
  }
})

test('a light hit freezes contact, interrupts the swing and shoves away from either side', () => {
  for (const side of [-1, 1]) {
    const run = street('fuse')
    const start = run.player.x
    const foe = incoming(run, side)
    run.step(dt, { ...neutral, strike: true })
    assert.equal(run.swingTime, 0)
    assert.equal(run.knockedDown, false)
    assert.deepEqual(fighterPose(run), { texture: 'fuse-combat', frame: 4 })
    assert.equal(run.player.face, side)
    run.step(dt, neutral)
    assert.equal(run.player.x, start)
    for (let i = 0; i < 16; i++) run.step(dt, neutral)
    assert.equal(run.player.hurt, 0)
    assert.ok(Math.abs(run.player.x - (start - side * 19)) < 0.001)
    assert.equal(foe.hp, foe.maxHp)
    assert.equal(run.combo, 0)
    assert.equal(run.walkDistance, 0)
    assert.equal(
      run.drainEffects().some((e) => e.type === 'fall' || e.type === 'hit'),
      false,
    )
  }
})

test('a pounce knocks every hero down, lands once and allows a protected counter on rising', () => {
  for (const { id } of fighters) {
    const run = street(id)
    const foe = incoming(run, 1, true)
    run.step(dt, neutral)
    run.step(dt, neutral)
    assert.ok(run.knockedDown)
    const hp = run.player.hp,
      start = run.player.x,
      y = run.player.y
    const poses = new Set()
    for (let i = 0; i < 60 && run.knockedDown; i++) {
      const pose = fighterPose(run)
      assert.equal(pose.texture, id === 'roxy' ? id : id + '-combat')
      poses.add(pose.frame - (id === 'roxy' ? 8 : 4))
      const early = i === 7
      run.step(dt, { ...neutral, y: 1, jump: early, strike: early || run.player.hurt < 0.06, special: early })
      if (run.knockedDown) {
        assert.equal(run.player.y, y)
        assert.equal(run.jumpTime + run.specialTime + run.swingTime, 0)
      }
    }
    assert.deepEqual([...poses], [0, 1, 2, 3])
    assert.ok(run.player.x < start - 60)
    assert.equal(run.knockedDown, false)
    assert.ok(run.invincible > 0.3 && run.swingTime > 0)
    assert.equal(run.drainEffects().filter((e) => e.type === 'fall' && e.player).length, 1)
    const side = run.player.face
    Object.assign(foe, { x: run.player.x + side * 40, y: run.player.y, face: -side, lunge: 0.1 })
    for (let i = 0; i < 8; i++) run.step(dt, neutral)
    assert.equal(run.player.hp, hp)
    assert.ok(foe.hp < foe.maxHp)
  }
})

test('three quick hits knock down, spaced hits do not, and the camera stays locked at either wall', () => {
  for (const side of [-1, 1]) {
    for (const gap of [48, 105]) {
      const run = street('brick')
      const camera = run.camera
      run.player.x = camera + (side === 1 ? 24 : VIEW_W - 24)
      for (let i = 0; i < 3; i++) {
        const foe = incoming(run, side)
        run.step(dt, neutral)
        foe.cooldown = 5
        assert.equal(run.knockedDown, i === 2 && gap === 48)
        for (let frame = 1; frame < gap; frame++) run.step(dt, neutral)
      }
      assert.equal(run.camera, camera)
      assert.equal(run.player.x - camera, side === 1 ? 16 : VIEW_W - 16)
    }
  }
})

test('the last hit shows a full fall before defeat, and a continue clears all recoil and queued actions', () => {
  const run = street('roxy')
  run.player.hp = 1
  incoming(run)
  run.step(dt, neutral)
  assert.equal(run.outcome, 'playing')
  assert.ok(run.knockedDown)
  for (let frame = 0; frame < 60 && run.outcome === 'playing'; frame++) {
    run.step(dt, { ...neutral, strike: true, jump: true })
  }
  assert.equal(run.reason, 'Fighter down')
  assert.deepEqual(fighterPose(run), { texture: 'roxy', frame: 10 })
  assert.deepEqual(
    run.drainEffects().map((e) => e.type),
    ['enemySwing', 'hurt', 'fall', 'lose'],
  )
  run.retry()
  run.step(dt, neutral)
  assert.equal(run.knockedDown, false)
  assert.equal(run.player.hurt + run.invincible + run.swingTime + run.jumpTime, 0)
  assert.equal(run.player.hp, run.player.maxHp)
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
  const run = street('brick', 1, districts[1].waves.length - 1)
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

test('unarmed street rivals telegraph their impact and show a painted prone frame on defeat', () => {
  for (const [kind, stage] of [
    ['rex', 0],
    ['bruiser', 1],
  ]) {
    const foe = street('roxy', stage).foes.find((f) => f.kind === kind)
    foe.weapon = undefined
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
  const run = street('fuse', 1, districts[1].waves.length - 1)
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
  assert.ok(run.knockedDown)
  while (run.knockedDown) run.step(dt, neutral)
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
