import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, neutral, RUN_SECONDS, VIEW_W } from '../src/game/core/combat.ts'
import { initialTeam, assign, reconnect, profileFor } from '../src/game/systems/team.ts'
import { defaults } from '../src/game/systems/bindings.ts'

const dt = 1 / 60
const right = { ...neutral, x: 1 }
const punch = { ...neutral, strike: true }
const special = { ...neutral, special: true }
const pad = (index) => ({ index, id: 'DualSense Wireless Controller', mapping: 'standard' })

function advance(run, frames, one = neutral, two = neutral) {
  for (let i = 0; i < frames; i++) run.step(dt, one, two)
}

function street() {
  const run = new Combat('fuse', 'normal', 'volt')
  advance(run, 12, neutral, right)
  assert.equal(run.gate, true)
  run.drainEffects()
  return run
}

test('co-op assigns distinct ports even when gamepads share an ID or have gaps in their indices', () => {
  const devices = [pad(0), pad(3)]
  assert.deepEqual(initialTeam([]), ['keyboard', null])
  assert.deepEqual(initialTeam([pad(3)]), ['keyboard', 3])
  const team = initialTeam(devices)
  assert.deepEqual(team, [0, 3])
  assert.deepEqual(assign(team, 1, 0), [3, 0])
  assert.deepEqual(assign(['keyboard', 3], 1, 'keyboard'), [3, 'keyboard'])
  assert.deepEqual(reconnect(team, [pad(3)]), [null, 3])
  assert.deepEqual(reconnect([null, 3], [pad(1), pad(3)]), [1, 3])
  assert.deepEqual(reconnect([3, 'keyboard'], devices), [3, 'keyboard'])
  const profiles = {
    team,
    controllers: devices,
    bindings: defaults,
    partnerBindings: { ...defaults, standard: { ...defaults.standard, strike: 5 } },
  }
  assert.equal(profileFor(profiles, 0).padLayout.strike, '□')
  assert.equal(profileFor(profiles, 1).padLayout.strike, 'R1')
})

test('two copies of one hero move and attack independently on one clock', () => {
  const run = new Combat('fuse', 'normal', 'fuse')
  const [a, b] = run.players
  const x = a.player.x,
    y = b.player.x
  advance(run, 3, { ...neutral, x: -1 }, right)
  assert.ok(a.player.x < x && b.player.x > y)
  assert.ok(Math.abs(run.remaining - (RUN_SECONDS - 3 * dt)) < 1e-8)
  run.step(dt, punch, { ...neutral, jump: true })
  assert.ok(a.swingTime > 0 && !b.swingTime)
  assert.ok(!a.jumpTime && b.jumpTime > 0)
  assert.notEqual(a.player.id, b.player.id)
  assert.equal(run.effects.find((e) => e.type === 'swing').slot, 0)
  assert.equal(run.effects.find((e) => e.type === 'jump').slot, 1)
})

test('simultaneous specials apply each hero’s own reaction and combo to their respective targets', () => {
  const run = street()
  const [a, b] = run.players
  a.player.x = 100
  b.player.x = 510
  for (const h of run.players) {
    Object.assign(run.foes[h.slot], { x: h.player.x + 25, y: h.player.y, hp: 100 })
  }
  // The extra rival catches Volt's special from the other side.
  Object.assign(run.foes[2], { x: b.player.x - 25, y: b.player.y })
  run.step(dt, special, special)
  assert.deepEqual(
    run.foes.map((f) => f.reaction),
    ['fuse', 'volt', 'volt'],
  )
  assert.deepEqual(
    run.players.map((h) => h.combo),
    [1, 2],
  )
  assert.deepEqual(
    run.effects.filter((e) => e.type === 'special').map((e) => e.slot),
    [0, 1],
  )
  assert.ok(a.specialTime > 0 && b.specialTime > 0)
  assert.equal(run.score, 40)
  assert.ok(run.players.every((h) => h.player.hp === h.player.maxHp))
})

test('a shared drop can be collected only once, and a thrown pipe passes through a teammate', () => {
  const run = street()
  const [a, b] = run.players
  Object.assign(a.player, { x: 125, y: 255 })
  Object.assign(b.player, { x: 110, y: 255 })
  run.items = [{ x: 123, y: 255, hp: 0, flash: 0, content: 'pipe', uses: 4 }]
  run.step(dt, punch, punch)
  advance(run, 26)
  assert.equal(run.items.length, 0)
  assert.equal(run.effects.filter((e) => e.type === 'pickup').length, 1)
  assert.equal(run.players.filter((h) => h.weapon).length, 1)
  const owner = a.weapon ? a : b,
    mate = a.weapon ? b : a
  Object.assign(owner.player, { x: 80, face: 1 })
  mate.player.x = 175
  const foe = run.foes[0]
  Object.assign(foe, { x: 255, y: 255, hp: 90 })
  run.step(
    dt,
    owner === a ? { ...neutral, throw: true } : neutral,
    owner === b ? { ...neutral, throw: true } : neutral,
  )
  advance(run, 24)
  assert.ok(foe.down > 0 && foe.hp < 90)
  assert.equal(mate.player.hp, mate.player.maxHp)
  assert.equal(run.effects.find((e) => e.type === 'hit').slot, owner.slot)
  assert.equal(mate.combo, 0)
  assert.equal(owner.combo, 1)
})

test('a rival’s throw strikes the first hero in its lane, including 2P, and only that player drops a weapon', () => {
  const run = street()
  const [a, b] = run.players
  a.weapon = { kind: 'bat', uses: 4 }
  b.weapon = { kind: 'pipe', uses: 2 }
  Object.assign(a.player, { x: 120, y: 250 })
  Object.assign(b.player, { x: 220, y: 250 })
  run.launchWeapon({ kind: 'bat', uses: 3 }, { ...run.foes[0], x: 365, y: 250, face: -1 })
  advance(run, 18)
  assert.equal(a.player.hp, a.player.maxHp)
  assert.equal(a.weapon.uses, 4)
  assert.equal(b.weapon, undefined)
  assert.ok(b.knockedDown && b.player.hp < b.player.maxHp)
  assert.ok(run.items.some((item) => !item.hp && item.content === 'pipe' && item.uses === 2))
  assert.equal(run.effects.find((e) => e.type === 'hurt').slot, 1)
})

test('the surviving teammate keeps fighting, then clearing the wave revives only the fallen fighter', () => {
  const run = street()
  const [a, b] = run.players
  run.step(dt, special, neutral)
  advance(run, 35)
  const cooldown = a.specialTime
  a.hurtPlayer(999, 1, true)
  advance(run, 60, punch, right)
  assert.ok(a.specialTime < cooldown - 0.8)
  assert.equal(a.player.hp, 0)
  assert.equal(a.knockedDown, true)
  assert.equal(a.swingTime, 0)
  assert.equal(run.outcome, 'playing')
  assert.ok(b.player.x > 220)
  run.foes = []
  run.step(dt, neutral, neutral)
  assert.equal(run.gate, false)
  assert.equal(a.player.hp, Math.ceil(a.player.maxHp * 0.35))
  assert.ok(!a.knockedDown && a.invincible > 0)
  assert.equal(b.player.hp, b.player.maxHp)
})

test('a trailing opponent’s final projectile lands without trapping the team between waves', () => {
  const run = street()
  const b = run.players[1]
  b.player.hp = 1
  run.launchWeapon({ kind: 'bat', uses: 2 }, { ...run.foes[0], x: b.player.x + 220, y: b.player.y, face: -1 })
  run.foes = []
  advance(run, 60)
  assert.ok(b.player.hp > 0)
  assert.ok(run.items.some((item) => item.content === 'bat' && item.uses === 2))
})

test('the camera waits for the rear player and both heroes stay in view as it scrolls', () => {
  const run = new Combat('brick', 'normal', 'volt')
  const [a, b] = run.players
  run.wave = run.district.waves.length
  advance(run, 300, neutral, right)
  assert.ok(a.player.x - run.camera >= 16)
  assert.equal(b.player.x - run.camera, VIEW_W - 16)
  const start = run.camera
  for (let i = 0; i < 300; i++) {
    run.step(dt, right, right)
    for (const h of run.players)
      assert.ok(h.player.x >= run.camera + 16 && h.player.x <= run.camera + VIEW_W - 16)
  }
  assert.ok(run.camera > start + 300)
})

test('a team wipe restores both checkpoint weapons, while timeout resets the whole run', () => {
  const run = new Combat('brick', 'normal', 'roxy')
  const gear = [
    { kind: 'bat', uses: 4 },
    { kind: 'pipe', uses: 2 },
  ]
  run.score = 600
  run.wave = run.district.waves.length
  run.camera = run.district.width - VIEW_W
  for (const h of run.players) {
    h.player.x = run.district.width - 33 - h.slot * 30
    h.weapon = { ...gear[h.slot] }
  }
  advance(run, 55, right, right)
  assert.equal(run.stage, 1)
  for (const h of run.players) {
    h.weapon.uses--
    h.hurtPlayer(999, 1, true)
  }
  advance(run, 60)
  assert.equal(run.outcome, 'lost')
  run.retry()
  assert.equal(run.stage, 1)
  assert.deepEqual(
    run.players.map((h) => h.weapon),
    gear,
  )
  assert.ok(run.players.every((h) => h.player.hp === h.player.maxHp))
  assert.equal(run.score, 600)
  run.remaining = dt
  run.step(dt, neutral)
  assert.equal(run.outcome, 'lost')
  run.retry()
  assert.equal(run.stage, 0)
  assert.equal(run.remaining, RUN_SECONDS)
  assert.ok(run.players.every((h) => !h.weapon))
})
