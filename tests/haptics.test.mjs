import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, neutral } from '../src/game/core/combat.ts'
import { CombatHaptics } from '../src/game/systems/haptics.ts'

function controller(index = 0) {
  const pulses = []
  const pad = {
    index,
    id: 'standard',
    connected: true,
    vibrationActuator: {
      async playEffect(type, options) {
        pulses.push({ type, ...options })
        return 'complete'
      },
      async reset() {
        pulses.push('stop')
      },
    },
  }
  return { pulses, pad }
}

test('each punch has a light swing and one stronger contact even when striking two enemies', () => {
  const run = new Combat('fuse')
  const haptics = new CombatHaptics()
  const { pad, pulses } = controller()
  haptics.track([pad], pad)
  for (let i = 0; i < 65 && !run.gate; i++) run.step(1 / 60, { ...neutral, x: 1 })
  run.items = []
  for (const foe of run.foes) Object.assign(foe, { x: run.player.x + 43, y: run.player.y, cooldown: 5 })
  run.drainEffects()
  for (let frame = 0; frame < 40; frame++) {
    run.step(1 / 60, { ...neutral, strike: true })
    const events = run.drainEffects()
    const before = pulses.length
    haptics.update((frame * 1000) / 60, events, 'fuse')
    const contacts = events.filter((e) => e.type === 'hit')
    assert.equal(
      pulses.length - before,
      Number(contacts.length > 0 || events.some((e) => e.type === 'swing')),
    )
    if (contacts.length) assert.equal(contacts.length, 2)
  }
  assert.equal(pulses.length, 6)
  for (const i of [1, 3, 5]) {
    assert.ok(pulses[i].strongMagnitude > pulses[i - 1].strongMagnitude)
    if (i > 1) assert.ok(pulses[i].duration > pulses[i - 2].duration)
  }
})

test('special rhythms match the fire, lightning, ground fracture and three wave fronts', () => {
  const patterns = {
    fuse: [0, 70, 185, 330],
    volt: [0, 80, 150, 255],
    brick: [0, 75, 255, 385],
    roxy: [0, 190, 380],
  }
  for (const [hero, expected] of Object.entries(patterns)) {
    const { pad, pulses } = controller()
    const haptics = new CombatHaptics()
    haptics.track([pad], pad)
    const times = []
    const crowd = [{ type: 'special' }, { type: 'smash', broken: true }, { type: 'hit', impact: 'special' }]
    for (let t = 0; t < 700; t += 5) {
      const before = pulses.length
      haptics.update(1000 + t, t ? [] : crowd, hero)
      if (pulses.length > before) times.push(t)
    }
    assert.deepEqual(times, expected)
    assert.ok(pulses.every((p) => p.type === 'dual-rumble' && p.duration > 0))
    if (hero === 'brick') assert.equal(pulses[1].strongMagnitude, 1)
    if (hero === 'roxy') assert.ok(pulses[0].strongMagnitude > pulses[2].strongMagnitude)
  }
})

test('hits preempt echoes and a pause, switch or disconnect cancels pending beats', () => {
  const haptics = new CombatHaptics()
  const a = controller()
  const b = controller(1)
  const cast = [{ type: 'special' }]
  const pads = [a.pad, b.pad]
  haptics.track(pads)
  haptics.update(0, cast, 'roxy')
  assert.equal(a.pulses.length + b.pulses.length, 0)
  haptics.track(pads, a.pad)
  haptics.update(10, cast, 'roxy')
  haptics.track(pads)
  haptics.update(200, [{ type: 'hurt', down: true }], 'roxy')
  haptics.update(390, [], 'roxy')
  assert.equal(a.pulses.length, 2)
  assert.equal(a.pulses[1].strongMagnitude, 1)
  haptics.update(500, cast, 'roxy')
  haptics.stop()
  haptics.update(690, [], 'roxy')
  assert.equal(a.pulses.at(-1), 'stop')
  haptics.update(900, cast, 'volt')
  haptics.track(pads, b.pad)
  haptics.update(980, [], 'volt')
  assert.equal(a.pulses.at(-1), 'stop')
  assert.equal(b.pulses.length, 0)
  haptics.update(1100, cast, 'brick')
  haptics.track([a.pad])
  haptics.update(1175, [], 'brick')
  assert.equal(b.pulses.at(-1), 'stop')
})

test('trigger-only, pulse-only, unsupported and rejected haptic actuators are safe', async () => {
  const haptics = new CombatHaptics()
  const { pad, pulses } = controller()
  pad.vibrationActuator.effects = ['trigger-rumble']
  haptics.track([pad], pad)
  const attack = [{ type: 'hit', impact: 'pipe', knockout: true }]
  haptics.update(0, attack, 'brick')
  assert.equal(pulses[0].type, 'trigger-rumble')
  assert.ok(pulses[0].leftTrigger > 0 && pulses[0].rightTrigger <= 1)
  const legacy = { pulse: async (power, ms) => pulses.push([power, ms]) }
  const updated = { ...pad, vibrationActuator: null, hapticActuators: [legacy] }
  haptics.track([updated])
  haptics.update(200, attack, 'brick')
  assert.deepEqual(pulses[1], [pulses[0].weakMagnitude, pulses[0].duration])
  updated.vibrationActuator = {
    playEffect: async () => {
      throw Error('Unavailable')
    },
  }
  haptics.update(400, attack, 'brick')
  await Promise.resolve()
  assert.deepEqual(pulses[2], pulses[1])
  haptics.update(600, attack, 'brick')
  haptics.stop()
  await Promise.resolve()
  assert.equal(pulses.length, 3, 'a late rejection must not replay a stopped effect')
  haptics.track([{ ...pad, vibrationActuator: null }])
  haptics.update(800, attack, 'brick')
  assert.equal(pulses.length, 3)
})
