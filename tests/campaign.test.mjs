import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, RUN_SECONDS, VIEW_W, neutral } from '../src/game/core/combat.ts'
import { districts, districtStarts, fighters } from '../src/game/data/cabinet.ts'
import { identifyPad, readPad } from '../src/game/systems/gamepad.ts'

const beat = 1 / 60
function fight(run, stop) {
  let time = 0
  while (time < RUN_SECONDS && run.outcome === 'playing' && !stop()) {
    const foe = run.foes.find((f) => f.hp > 0 && Math.abs(f.x - run.player.x) < 95)
    const incoming = run.thrown.some((shot) => {
      const distance = (run.player.x - shot.x) * shot.face
      return shot.thrower !== 'player' && !shot.deflected && distance > 0 && distance < 170
    })
    run.step(beat, {
      ...neutral,
      x: run.gate ? 0 : 1,
      strike: true,
      special: !!foe && !run.specialTime,
      jump: incoming || (!!run.boss?.sweep && run.boss.windup > 0 && run.boss.windup < 0.35),
    })
    run.drainEffects()
    time += beat
  }
  return time
}
for (const f of fighters) {
  test(f.name + ' can defeat the foreman and the captain within seven minutes', () => {
    const run = new Combat(f.id)
    const elapsed = fight(run, () => !!run.boss)
    assert.equal(run.stage, 1)
    assert.equal(run.boss.kind, 'marcos')
    assert.equal(run.boss.hp, run.boss.maxHp)
    assert.equal(run.outcome, 'playing')
    const secondHalf = fight(run, () => run.boss?.kind === 'captain')
    assert.equal(run.stage, districts.length - 1)
    assert.equal(run.boss.kind, 'captain')
    assert.equal(run.outcome, 'playing')
    const bossTime = fight(run, () => false)
    assert.equal(run.outcome, 'won')
    assert.ok(elapsed + secondHalf + bossTime < RUN_SECONDS)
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

test('clearing a fight at either edge holds the view until the fighter walks', () => {
  for (const screenX of [16, VIEW_W - 16]) {
    const run = new Combat('volt')
    // At the right edge of the first arena the fighter is already past the next wave marker.
    while (!run.gate) run.step(beat, { ...neutral, x: 1 })
    const locked = run.camera
    run.player.x = locked + screenX
    for (const foe of run.foes) Object.assign(foe, { hp: 0, down: 0.2 })
    for (let i = 0; i < 60; i++) run.step(beat, neutral)
    assert.equal(run.gate, false)
    assert.equal(run.wave, 1)
    assert.equal(run.camera, locked)
    assert.equal(run.player.x - run.camera, screenX)
    for (let i = 0; i < 400 && !run.gate; i++) {
      const previousCamera = run.camera
      run.step(beat, { ...neutral, x: 1 })
      assert.ok(run.camera >= previousCamera && run.camera - previousCamera < 2 * run.fighter.pace * beat)
      assert.ok(run.player.x - run.camera <= VIEW_W - 14)
    }
    assert.equal(run.wave, 2)
    assert.equal(run.gate, true)
  }
})

test('each district exit holds its own scenery until the camera cuts under a fully opaque fade', () => {
  for (let stage = 0; stage < districts.length - 1; stage++) {
    const run = new Combat('volt')
    run.stage = stage
    run.wave = run.district.waves.length
    const end = districtStarts[stage] + run.district.width
    run.camera = end - VIEW_W
    run.player.x = end - 35
    run.player.y = 229
    run.step(beat, { ...neutral, jump: true })
    for (let i = 0; i < 8 && !run.crossing; i++) run.step(beat, { ...neutral, x: 1 })
    assert.ok(run.crossing)
    const departureX = run.player.x,
      time = run.remaining,
      airborne = run.jumpTime
    let swaps = 0,
      sawFadeOut = false,
      sawFadeIn = false
    for (let i = 0; i < 80 && run.crossing; i++) {
      const before = run.stage,
        opacity = run.districtFade
      run.step(beat, { ...neutral, x: 1, y: 1, special: true })
      if (run.stage !== before) {
        assert.equal(opacity, 1)
        assert.equal(run.districtFade, 1)
        swaps++
      }
      if (run.stage === stage) {
        sawFadeOut ||= run.districtFade > 0 && run.districtFade < 1
        assert.equal(run.camera, end - VIEW_W)
        assert.equal(run.player.x, departureX)
      } else {
        sawFadeIn ||= run.districtFade > 0 && run.districtFade < 1
        assert.equal(run.camera, districtStarts[stage + 1])
        assert.equal(run.player.x - run.camera, 78)
      }
      assert.equal(run.remaining, time)
      assert.equal(run.player.y, 229)
      assert.equal(run.jumpTime, airborne)
    }
    assert.ok(sawFadeOut && sawFadeIn)
    assert.equal(swaps, 1)
    assert.equal(run.stage, stage + 1)
    assert.equal(run.districtFade, 0)
    assert.equal(run.crossing, false)
    run.step(beat, { ...neutral, x: 1 })
    assert.ok(run.player.x > run.camera + 78)
  }
})

test('a continue restores the district entry score, health and time', () => {
  const run = new Combat('brick')
  fight(run, () => run.stage === 1)
  const entryScore = run.score,
    entryTime = run.remaining
  for (let i = 0; i < 10000 && run.outcome === 'playing'; i++)
    run.step(beat, { ...neutral, x: run.gate ? 0 : 1 })
  assert.equal(run.reason, 'Fighter down')
  run.retry()
  assert.equal(run.stage, 1)
  assert.equal(run.score, entryScore)
  assert.equal(run.remaining, entryTime)
  assert.equal(run.player.hp, run.player.maxHp)
  assert.equal(run.foes.length, 0)
})

test('reinforcements flank the player and the same encounter stays locked until both crews fall', () => {
  const run = new Combat('fuse')
  run.wave = run.district.waves.findIndex((wave) => wave.backup)
  const wave = run.district.waves[run.wave]
  run.player.x = wave.at
  run.camera = run.player.x - 220
  run.player.hp -= 20
  const hp = run.player.hp
  run.step(beat, neutral)
  const number = run.wave
  assert.deepEqual(
    run.foes.map((foe) => foe.kind),
    wave.foes,
  )
  run.foes.forEach((foe) => {
    foe.hp = 0
  })
  run.step(beat, neutral)
  assert.equal(run.gate, true)
  assert.equal(run.wave, number)
  assert.equal(run.player.hp, hp)
  assert.deepEqual(
    run.foes.map((foe) => foe.kind),
    wave.backup,
  )
  assert.ok(run.foes.some((foe) => foe.x < run.player.x) && run.foes.some((foe) => foe.x > run.player.x))
  run.foes.forEach((foe) => {
    foe.hp = 0
  })
  run.step(beat, neutral)
  assert.equal(run.gate, false)
  assert.equal(run.player.hp, hp + 7)
  assert.deepEqual(
    run.drainEffects().map((e) => e.type),
    ['wave', 'backup'],
  )
})

test('timeout ends the credit and allows a fresh seven-minute run', () => {
  const run = new Combat('volt')
  assert.equal(RUN_SECONDS, 420)
  for (let i = 0; i < RUN_SECONDS / beat + 2; i++) run.step(beat, neutral)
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
    ['jump', 'special', 'land'],
  )
  run.step(beat, neutral)
  run.step(beat, { ...neutral, special: true })
  assert.equal(run.drainEffects()[0].type, 'special')
})

test('controller names and USB IDs select legends that agree with the physical button indices', () => {
  const layouts = [
    ['DualSense Wireless Controller', 'standard', 'DualSense', ['✕', '○', '□', '△']],
    [
      'Wireless Controller (STANDARD GAMEPAD Vendor: 054C Product: 0CE6)',
      'standard',
      'DualSense',
      ['✕', '○', '□', '△'],
    ],
    ['054c-0df2-Wireless Controller', 'standard', 'DualSense', ['✕', '○', '□', '△']],
    ['DualShock 4', 'standard', 'PlayStation', ['✕', '○', '□', '△']],
    ['054c-09cc-Wireless Controller', '', 'PlayStation', ['□', '✕', '○', '△']],
    ['Xbox Elite Wireless Controller', 'standard', 'Xbox', ['A', 'B', 'X', 'Y']],
    ['Nintendo Switch Pro Controller', 'standard', 'Nintendo Switch', ['B', 'A', 'Y', 'X']],
    ['Generic Gamepad', 'standard', '', ['A', 'B', 'X', 'Y']],
    ['Arcade Stick', '', '', ['1', '2', '3', '4']],
  ]
  for (const [id, mapping, name, labels] of layouts) {
    const layout = identifyPad({ id, mapping })
    assert.equal(layout.name, name, id)
    labels.forEach((label, index) => {
      const buttons = labels.map((_, i) => ({ pressed: i === index }))
      const actions = readPad({ mapping, buttons, axes: [] })
      for (const [action, pressed] of Object.entries(actions)) {
        if (pressed) assert.equal(layout[action], label, id + ' ' + action)
      }
    })
  }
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
  for (const mapping of ['standard', '']) {
    const toss = readPad(pad(mapping, [3], []))
    assert.ok(toss.throw && !toss.strike && !toss.special && !toss.jump)
  }
})
