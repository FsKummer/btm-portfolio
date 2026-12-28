import test from 'node:test'
import assert from 'node:assert/strict'
import { Combat, neutral } from '../src/game/core/combat.ts'
import { FightSync, encode, decode } from '../src/game/online/sync.ts'
import { inviteCode, newCode, isMessage } from '../src/game/online/protocol.ts'

test('only complete, newly generated room links are invitations', () => {
  const first = newCode()
  assert.notEqual(first, newCode())
  assert.equal(inviteCode('#join=' + first), first)
  for (const hash of ['#join=', '#join=' + first.slice(1), '#join=' + first + '&user=1', '#play', first])
    assert.equal(inviteCode(hash), undefined)
})

test('online input preserves all button combinations and both analog axes', () => {
  for (let flags = 0; flags < 16; flags++) {
    const input = {
      x: -0.374,
      y: 1,
      strike: !!(flags & 1),
      throw: !!(flags & 2),
      jump: !!(flags & 4),
      special: !!(flags & 8),
    }
    const move = encode(input)
    assert.ok(isMessage({ type: 'input', move }))
    const output = decode(move)
    assert.ok(Math.abs(output.x - input.x) < 0.004)
    assert.deepEqual({ ...output, x: input.x }, input)
  }
})

test('invalid peer messages cannot select unknown fighters or replay unbounded input', () => {
  const lineup = { type: 'start', selected: 0, partner: 1, difficulty: 'extreme' }
  assert.ok(isMessage(lineup))
  for (const message of [
    null,
    false,
    {},
    { type: 'damage', hp: 0 },
    { type: 'pause', value: 'false' },
    { type: 'pick', fighter: -1 },
    { type: 'pick', fighter: 1.1 },
    { ...lineup, selected: 4 },
    { ...lineup, partner: '1' },
    { ...lineup, difficulty: 'invalid' },
    ...[-1, 0.1, 255, 2 ** 20, NaN, null].map((move) => ({ type: 'input', move })),
    ...[null, [], [null], ['1'], [false], [1.2], [2 ** 40], Array(11).fill(0)].map((frames) => ({
      type: 'ticks',
      frames,
    })),
  ])
    assert.equal(isMessage(message), false)
})

test('high refresh rates do not consume taps between ticks and packet bursts preserve both button edges', () => {
  const host = new FightSync(),
    guest = new FightSync()
  const run = new Combat('fuse', 'hard', 'volt')
  const tap = { ...neutral, special: true }
  host.input(guest.guest(tap))
  assert.equal(guest.guest(tap), undefined)
  host.input(guest.guest(neutral))
  assert.deepEqual(
    host.host(run, 1 / 120, () => assert.fail('early sample')),
    [],
  )
  const frames = host.host(run, 1 / 40, () => tap)
  assert.equal(frames.length, 2)
  assert.deepEqual(
    run
      .drainEffects()
      .filter((e) => e.type === 'special')
      .map((e) => e.slot),
    [0, 1],
  )
})

test('an ordered input replay matches the host through all districts, bosses and rescue', () => {
  const host = new FightSync(),
    guest = new FightSync()
  const live = new Combat('fuse', 'normal', 'volt'),
    copy = new Combat('fuse', 'normal', 'volt')
  let fighting = 0
  const districts = new Set()
  const bosses = new Set()
  for (let i = 0; i < 2100 && live.outcome === 'playing'; i++) {
    districts.add(live.stage)
    if (live.boss) bosses.add(live.boss.kind)
    fighting = live.gate ? fighting + 1 : 0
    const walk = { ...neutral, strike: true, x: Number(!live.gate), jump: !!fighting && fighting % 7 === 0 }
    const p1 = { ...walk, special: fighting >= 8 && fighting % 4 === 0 }
    const change = guest.guest({ ...walk, special: fighting % 4 === 1 })
    if (change !== undefined) host.input(change)
    // Simulate the host rendering at varying speeds, and the guest receiving bursts.
    const packets = [1 / 120, 1 / 24, 0.15].map((dt) => host.host(live, dt, () => p1))
    for (const frames of packets) {
      if (!frames.length) continue
      assert.ok(isMessage({ type: 'ticks', frames }))
      guest.replay(copy, JSON.parse(JSON.stringify(frames)))
    }
    assert.deepEqual(copy.drainEffects(), live.drainEffects())
    if (i % 100 === 0) assert.deepEqual(copy, live)
  }
  assert.deepEqual([...districts], [0, 1, 2, 3])
  assert.deepEqual([...bosses], ['marcos', 'captain'])
  assert.equal(live.outcome, 'won')
  assert.deepEqual(copy, live)
})
