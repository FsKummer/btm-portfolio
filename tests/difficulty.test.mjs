import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, neutral, RUN_SECONDS, VIEW_W } from '../src/game/core/combat.ts'
import { districts, districtStarts, enemies, fighters, isBoss } from '../src/game/data/cabinet.ts'
import { campaignFor, difficulties, enemyCount } from '../src/game/data/difficulty.ts'
import { enemyPose } from '../src/game/systems/fighterAnimation.ts'

const dt = 1 / 60
function advance(run, frames, input = neutral, partner = neutral) {
  for (let i = 0; i < frames; i++) run.step(dt, input, partner)
}

function encounter(difficulty = 'normal', stage = 0, wave = 0, partner) {
  const run = new Combat('fuse', difficulty, partner)
  run.stage = stage
  run.wave = wave
  for (const hero of run.players) hero.player.x = districtStarts[stage] + run.district.waves[wave].at
  run.camera =
    districtStarts[stage] +
    Math.min(run.district.width - VIEW_W, Math.max(0, run.district.waves[wave].at - 220))
  run.step(dt, neutral)
  assert.ok(run.gate)
  run.drainEffects()
  return run
}

function isolate(run, kind, offset) {
  const foe = run.foes.find((f) => f.kind === kind)
  assert.ok(foe)
  run.foes = [foe]
  Object.assign(foe, { x: run.player.x + offset, y: run.player.y, cooldown: 0 })
  return foe
}

test('each solo tier increases crew size and response speed without increasing enemy health', () => {
  assert.equal(new Combat('fuse').difficulty, 'normal')
  assert.deepEqual(
    difficulties.map((level) => enemyCount(level)),
    [53, 72, 91, 110],
  )
  let previous = Infinity
  for (const [level, difficulty] of difficulties.entries()) {
    const run = encounter(difficulty)
    assert.equal(run.foes.length, level + 1)
    const foe = isolate(run, 'punk', 200)
    assert.equal(foe.hp, 44)
    let frames = 0
    while (run.player.hp === run.player.maxHp && frames < 200) {
      run.step(dt, neutral)
      frames++
    }
    assert.ok(frames < 200 && frames < previous)
    assert.ok(foe.windupTotal >= 0.28)
    previous = frames
  }
})

test('co-op expands every encounter without duplicating bosses or crowding the street', () => {
  assert.deepEqual(
    difficulties.map((level) => enemyCount(level, 'coop')),
    [72, 100, 128, 153],
  )
  const size = (wave) => wave.foes.length + (wave.backup?.length ?? 0)
  for (const difficulty of difficulties) {
    const solo = campaignFor(difficulty, 'solo')
    const team = campaignFor(difficulty, 'coop')
    for (const [stage, district] of team.entries()) {
      assert.equal(district.waves.length, solo[stage].waves.length)
      for (const [index, wave] of district.waves.entries()) {
        const base = solo[stage].waves[index]
        assert.equal(wave.at, base.at)
        assert.ok(size(wave) > size(base))
        assert.ok(wave.foes.length <= 6)
        if (wave.backup) assert.ok(wave.backup.length >= 2 && wave.backup.length <= 6)
        assert.deepEqual([...wave.foes, ...(wave.backup ?? [])].filter(isBoss), base.foes.filter(isBoss))
      }
    }
  }
})

test('both co-op bosses scale health and recovery, leaving ordinary rivals at their base health', () => {
  for (const [index, difficulty] of difficulties.entries()) {
    for (const stage of [1, 3]) {
      const wave = districts[stage].waves.length - 1
      const solo = encounter(difficulty, stage, wave)
      const team = encounter(difficulty, stage, wave, 'volt')
      const base = stage === 1 ? 225 : 285
      assert.equal(solo.boss.hp, base)
      assert.equal(team.boss.maxHp, Math.round(base * [1.25, 1.5, 1.75, 2][index]))
      assert.equal(team.boss.hp, team.boss.maxHp)
      for (const foe of team.foes) if (!isBoss(foe.kind)) assert.equal(foe.hp, enemies[foe.kind].hp)
      for (const run of [solo, team]) {
        run.boss.windup = dt
        run.step(dt, neutral)
      }
      const ratio = team.boss.cooldown / solo.boss.cooldown
      assert.ok(Math.abs(ratio - [1, 0.92, 0.86, 0.8][index]) < 1e-8)
    }
  }
})

test('an Extreme co-op crew has separate spawn positions clear of both players', () => {
  const run = new Combat('fuse', 'extreme', 'volt')
  run.players[1].player.x = run.district.waves[0].at
  run.step(dt, neutral)
  assert.equal(run.foes.length, 6)
  for (const [i, foe] of run.foes.entries()) {
    for (const hero of run.players) assert.ok(Math.abs(foe.x - hero.player.x) >= 84)
    for (const other of run.foes.slice(0, i)) assert.ok(Math.hypot(foe.x - other.x, foe.y - other.y) >= 48)
  }
})

test('an Arc Wasp between two fighters lines up a shot even when the targets are nearly tied', () => {
  const run = encounter('normal', 0, 3, 'brick')
  const wasp = isolate(run, 'wasp', 90)
  // The wasp slightly favors one player but the other is 82 pixels closer.
  const preferred = run.players[wasp.id % 2].player
  const nearer = run.players[1 - (wasp.id % 2)].player
  Object.assign(nearer, { x: run.camera + 24, y: 231 })
  Object.assign(preferred, { x: run.camera + 286, y: 265 })
  Object.assign(wasp, { x: run.camera + 113, y: 248 })
  advance(run, 60)
  assert.ok(run.drainEffects().some((e) => e.type === 'zap'))
})

test('walking slows during punches and early taps are buffered only once', () => {
  for (const fighter of fighters) {
    const run = new Combat(fighter.id)
    const start = run.player.x
    advance(run, 12, { ...neutral, x: 1 })
    const pace = (run.player.x - start) / (12 * dt)
    assert.ok(Math.abs(pace - fighter.pace) < 0.001)
    run.step(dt, { ...neutral, strike: true })
    const before = run.player.x
    advance(run, 10, { ...neutral, x: 1 })
    const punchingPace = (run.player.x - before) / (10 * dt)
    assert.ok(Math.abs(punchingPace / pace - 0.76) < 0.001)
    assert.ok(run.swingTime > 0)
    run.step(dt, { ...neutral, strike: true })
    advance(run, 40)
    assert.equal(run.attackStep, 2)
    run.step(dt, { ...neutral, jump: true })
    advance(run, 45)
    run.step(dt, { ...neutral, jump: true })
    advance(run, 70)
    assert.equal(run.drainEffects().filter((e) => e.type === 'jump').length, 2)
  }
})

test('a second attacker circles behind the player and the pair stagger their attacks', () => {
  const run = encounter()
  const [front, rear] = run.foes
  front.x = run.player.x + 100
  rear.x = run.player.x + 170
  let circled = false
  const starts = []
  for (let i = 0; i < 200; i++) {
    run.step(dt, neutral)
    if (rear.flank && Math.abs(rear.y - run.player.y) > 34) circled = true
    for (const foe of run.foes) if (foe.windup === foe.windupTotal) starts.push(i)
  }
  assert.ok(circled)
  assert.ok(front.x > run.player.x && rear.x < run.player.x)
  assert.ok(starts.length >= 2)
  assert.ok(starts.slice(1).every((frame, i) => (frame - starts[i]) * dt >= run.tuning.attackGap))
})

test('harder attackers wait out takeoff and time their strike for landing', () => {
  for (const level of ['normal', 'hard', 'extreme']) {
    const run = encounter(level)
    const foe = isolate(run, 'punk', 55)
    run.step(dt, { ...neutral, jump: true })
    assert.equal(foe.windup > 0, level === 'normal')
    advance(run, 49)
    assert.equal(run.player.hp < run.player.maxHp, level !== 'normal')
  }
})

test('a Byte Hound crouches silently, snarls on takeoff and can be sidestepped', () => {
  for (const dodge of [false, true]) {
    const run = encounter('normal', 0, 1)
    const hound = isolate(run, 'hound', 151)
    run.step(dt, neutral)
    assert.equal(enemyPose(hound, 0).frame, 4)
    assert.deepEqual(run.drainEffects(), [])
    const start = hound.x,
      lane = hound.y
    advance(run, 23, { ...neutral, y: dodge ? -1 : 0 })
    assert.equal(hound.x, start)
    assert.deepEqual(run.drainEffects().map((e) => e.type), dodge ? ['step'] : [])
    advance(run, 12)
    assert.ok(hound.x < start && hound.lunge > 0)
    assert.equal(run.drainEffects().filter((e) => e.type === 'snarl').length, 1)
    assert.equal(enemyPose(hound, 0).frame, 5)
    for (let i = 0; i < 25 && hound.lunge; i++) {
      run.step(dt, neutral)
      assert.equal(hound.y, lane)
    }
    assert.equal(hound.lunge, 0)
    assert.equal(run.player.hp === run.player.maxHp, dodge)
    assert.equal(run.knockedDown, !dodge)
  }
})

test('Arc Wasp shots travel, miss after a lane change, and are cleared by specials or a district retry', () => {
  for (const action of ['stand', 'dodge', 'special', 'retry']) {
    const run = encounter('hard', 0, 3)
    const wasp = isolate(run, 'wasp', 220)
    run.step(dt, neutral)
    assert.ok(wasp.windup && wasp.shot)
    advance(run, 37)
    assert.equal(run.bolts.length, 1)
    assert.ok(run.bolts[0].x < wasp.x && run.bolts[0].x > run.player.x)
    assert.ok(run.drainEffects().some((e) => e.type === 'zap'))
    if (action === 'retry') {
      run.remaining = dt
      run.step(dt, neutral)
      run.retry()
      assert.equal(run.difficulty, 'hard')
      assert.equal(run.bolts.length, 0)
      assert.equal(run.foes.length, 0)
      assert.equal(run.remaining, RUN_SECONDS)
      continue
    }
    advance(run, 10, { ...neutral, y: action === 'dodge' ? -1 : 0 })
    if (action === 'special') {
      run.step(dt, { ...neutral, special: true })
      assert.equal(run.bolts.length, 0)
    }
    advance(run, 24)
    assert.equal(run.player.hp < run.player.maxHp, action === 'stand')
    assert.ok(wasp.x - run.player.x < 200)
  }
})

test('a boss can fight back after a knockdown even against repeated jump kicks', () => {
  for (const stage of [1, 3]) {
    const run = encounter('normal', stage, districts[stage].waves.length - 1)
    run.boss.x = run.player.x + 48
    run.boss.y = run.player.y
    for (let frame = 0; frame < 180; frame++) {
      run.step(dt, { ...neutral, strike: true, jump: frame % 60 === 0 })
    }
    const events = run.drainEffects()
    assert.ok(events.some((e) => e.impact === 'kick'))
    assert.ok(events.some((e) => e.type === 'enemySwing' || e.type === 'slam'))
  }
})

// Choose inputs ten times a second. Jump on a tell, carry the kick through a
// crowd and spend the special when surrounded. No state edits or extra lives.
function play(run, hero = run.players[0]) {
  if (!run.gate) return { ...neutral, x: 1 }
  const p = hero.player
  const live = run.foes.filter((foe) => foe.hp && !foe.down)
  const close = live.filter((foe) => Math.abs(foe.x - p.x) < 138 && Math.abs(foe.y - p.y) < 64)
  const danger =
    live.some(
      (foe) =>
        foe.windup &&
        !foe.shot &&
        foe.windup < 0.32 &&
        Math.abs(foe.x - p.x) < 192 &&
        Math.abs(foe.y - p.y) < (foe.sweep ? 64 : 32),
    ) ||
    run.bolts.some(
      (bolt) => (p.x - bolt.x) * bolt.vx > 0 && Math.abs(bolt.x - p.x) < 103 && Math.abs(bolt.y - p.y) < 18,
    )
  const special =
    !hero.specialTime &&
    hero.invincible < 0.25 &&
    close.length > 0 &&
    (close.length >= 2 || danger || !!run.boss)
  const jump = !special && hero.invincible < 0.2 && danger
  const x = hero.jumpTime > 0.14 && hero.jumpTime < 0.4 && live.length > 1 ? p.face : 0
  return { x, y: 0, strike: true, jump, special }
}

for (const difficulty of difficulties) {
  test('all four fighters can clear every encounter on ' + difficulty + ' in a single credit', () => {
    for (const fighter of fighters) {
      const run = new Combat(fighter.id, difficulty)
      let kills = 0
      for (let i = 0; i < (RUN_SECONDS + 4) * 10 && run.outcome === 'playing'; i++) {
        advance(run, 6, play(run))
        kills += run.drainEffects().filter((e) => e.type === 'ko').length
      }
      assert.equal(run.outcome, 'won', fighter.name + ' at ' + run.district.name)
      assert.equal(kills, enemyCount(difficulty))
      assert.ok(run.remaining > 0)
    }
  })

  test('every co-op pair can stay on screen and finish ' + difficulty + ' together', () => {
    for (const first of fighters) {
      for (const second of fighters) {
        const run = new Combat(first.id, difficulty, second.id)
        const [one, two] = run.players
        let kills = 0
        for (let i = 0; i < (RUN_SECONDS + 4) * 10 && run.outcome === 'playing'; i++) {
          advance(run, 6, play(run, one), play(run, two))
          kills += run.drainEffects().filter((e) => e.type === 'ko').length
          for (const { player } of run.players) {
            assert.ok(player.x >= run.camera + 16 && player.x <= run.camera + VIEW_W - 16)
          }
        }
        const context = first.name + ' and ' + second.name + ' at ' + run.district.name
        assert.equal(run.outcome, 'won', context)
        assert.equal(kills, enemyCount(difficulty, 'coop'), context)
      }
    }
  })
}

test('holding Strike in place no longer clears Normal', () => {
  const run = new Combat('fuse')
  for (let i = 0; i < RUN_SECONDS * 60 && run.outcome === 'playing'; i++) {
    run.step(dt, { ...neutral, x: run.gate ? 0 : 1, strike: true })
    run.drainEffects()
  }
  assert.equal(run.reason, 'Fighter down')
})

test('two players holding Strike alone cannot clear Normal or higher', () => {
  for (const difficulty of ['normal', 'hard', 'extreme']) {
    const run = new Combat('fuse', difficulty, 'volt')
    for (let i = 0; i < RUN_SECONDS * 60 && run.outcome === 'playing'; i++) {
      const input = { ...neutral, x: run.gate ? 0 : 1, strike: true }
      run.step(dt, input, input)
      run.drainEffects()
    }
    assert.equal(run.reason, 'Fighter down', difficulty)
  }
})
