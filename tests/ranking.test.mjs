import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { Combat, neutral } from '../src/game/core/combat.ts'
import { FightSync, encode } from '../src/game/online/sync.ts'
import { isMessage } from '../src/game/online/protocol.ts'
import { maxTicks, Recording, validName } from '../src/game/ranking/board.ts'
import { rankings } from '../server/rankings.ts'
import { verify } from '../server/replay.ts'

const player = (n) => ({ id: n.toString(16).padStart(32, '0'), name: 'Player' + n })

function record(coop, retry = false) {
  const sync = new FightSync(),
    tape = new Recording()
  const game = new Combat('fuse', 'normal', coop ? 'volt' : undefined)
  let fighting = 0
  for (let i = 0; i < 4000; i++) {
    if (game.outcome !== 'playing') {
      if (!retry || game.outcome === 'won' || !game.remaining) break
      game.retry()
      retry = false
    }
    fighting = game.gate ? fighting + 1 : 0
    const move = {
      ...neutral,
      strike: !retry,
      x: Number(!game.gate),
      jump: !retry && !!fighting && fighting % 7 === 0,
    }
    const a = () => ({ ...move, special: !retry && fighting >= 8 && fighting % 4 === 0 })
    const b = () => ({ ...move, special: fighting % 4 === 1 })
    for (const dt of [1 / 120, 1 / 24, 0.15]) tape.add(sync.host(game, dt, a, coop ? b : undefined))
    game.drainEffects()
  }
  assert.equal(game.outcome, 'won')
  return {
    players: game.players.map((_, i) => player(i)),
    heroes: game.players.map((h) => h.fighter.id),
    score: game.score,
    won: true,
    tape: tape.tape,
    difficulty: game.difficulty,
  }
}

test('post only a verified score from a finished run, including checkpoint retries and both heroes', () => {
  for (const submission of [record(false), record(true), record(false, true)]) {
    const saved = verify(submission)
    assert.equal(saved.entry.score, submission.score)
    assert.ok(saved.entry.time > 0 && saved.entry.time <= 420000)
    assert.deepEqual(
      saved.entry.names,
      submission.players.map((p) => p.name),
    )
    assert.deepEqual(saved.entry.heroes, submission.heroes)
    assert.equal(verify({ ...submission, score: submission.score + 1 }), undefined)
    assert.equal(verify({ ...submission, tape: submission.tape.slice(0, -2) }), undefined)
  }
})

test('a defeated player may post points earned, without claiming a clear time', () => {
  const run = new Combat('fuse', 'extreme')
  const tape = new Recording(),
    sync = new FightSync()
  for (let i = 0; i < 500 && run.outcome === 'playing'; i++) {
    tape.add(sync.host(run, 0.15, () => ({ ...neutral, x: Number(i < 6), special: i === 12 })))
  }
  assert.equal(run.outcome, 'lost')
  assert.ok(run.score > 0)
  const data = {
    score: run.score,
    won: false,
    heroes: ['fuse'],
    players: [player(1)],
    difficulty: 'extreme',
    tape: tape.tape,
  }
  assert.equal(verify(data).entry.time, null)
  assert.equal(verify({ ...data, won: true }), undefined)
})

test('nickname and replay bounds apply to network messages and direct submissions', () => {
  for (const name of ['P1', 'Ñina', 'João', 'Mia 2', 'A.B-C_D']) assert.ok(validName(name))
  for (const name of [null, '', ' ', 'abcdefghijk', '<hi>', 'a\nb', '-x', 'x ', '👾']) {
    assert.equal(validName(name), false)
    assert.equal(isMessage({ type: 'tag', player: { ...player(1), name } }), false)
  }
  assert.ok(isMessage({ type: 'tag', player: player(1) }))
  const idle = encode(neutral)
  const frame = idle * 2 ** 20 + idle
  const body = {
    players: [player(1)],
    heroes: ['fuse'],
    difficulty: 'normal',
    score: 90,
    won: false,
    tape: [frame, 1],
  }
  for (const tape of [
    null,
    [],
    [0],
    ['10', 5],
    [frame, 0],
    [frame, 1.2],
    [frame, maxTicks + 1],
    [frame, 1, frame, 1],
    [frame + 1, 5],
    [-1, 1],
    [2 ** 40, 5],
    [255 * 2 ** 20 + idle, 4],
  ])
    assert.equal(verify({ ...body, tape }), undefined)
  for (const patch of [
    { heroes: ['pirate'] },
    { players: [] },
    { heroes: ['volt', 'brick'] },
    { difficulty: 'bonus' },
    { players: [{}] },
  ])
    assert.equal(verify({ ...body, ...patch }), undefined)
})

// Exercise the exact Redis scripts without cloud credentials or public scores.
const installed = ['redis-server', 'redis-cli'].every((name) => spawnSync(name, ['--version']).status === 0)
test(
  'permanent top 100, personal rank 101, best updates, co-op pairing and submission limits',
  { skip: !installed },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'bitrot-redis-'))
    const socket = join(dir, 'test.sock')
    const server = spawn(
      'redis-server',
      ['--port', '0', '--unixsocket', socket, '--dir', dir, '--save', '', '--appendonly', 'no'],
      { stdio: 'ignore' },
    )
    t.after(() => {
      server.kill()
      rmSync(dir, { recursive: true, force: true })
    })
    for (let i = 0; !existsSync(socket) && i < 100; i++) await wait(15)
    const command = (...args) =>
      execFileSync('redis-cli', ['--raw', '-s', socket, ...args.map(String)], { encoding: 'utf8' }).trim()
    const db = rankings(
      {
        eval: async (script, keys, args) => {
          const wrapped = 'local function run()\n' + script + '\nend return cjson.encode(run())'
          return JSON.parse(command('EVAL', wrapped, keys.length, ...keys, ...args))
        },
      },
      'test',
    )
    const run = (n, score, time = null, ids = [n]) => ({
      difficulty: 'normal',
      digest: 'replay' + n + '-' + score + '-' + time,
      players: ids.map((id) => player(id).id),
      entry: { score, time, names: ids.map((id) => player(id).name), heroes: ids.map(() => 'volt') },
    })
    for (let n = 1; n <= 101; n++) await db.submit(run(n, 10 * n))
    const low = await db.board('solo', 'normal', player(1).id)
    assert.equal(low.top.length, 100)
    assert.equal(low.top[0].score, 1010)
    assert.equal(low.personal.rank, 101)
    assert.equal(low.personal.entry.score, 10)
    assert.equal(command('TTL', 'test:solo:normal'), '-1')
    assert.equal(command('TTL', 'test:solo:normal:rows'), '-1')
    assert.equal(command('TTL', 'test:solo:normal:best'), '-1')
    assert.deepEqual(await db.board('solo', 'hard', player(1).id), { top: [], personal: null })
    assert.ok(await db.submit(run(1, 10)))
    assert.equal(await db.submit({ ...run(1, 10), players: [player(88).id] }), false)
    for (const value of [run(1, 1010, 22000), run(1, 1000, 1000), run(2, 1010, 25000)]) await db.submit(value)
    const winner = await db.board('solo', 'normal', player(1).id)
    assert.equal(winner.personal.rank, 1)
    assert.equal(winner.personal.entry.time, 22000)
    await db.submit(run(102, 400, null, [1, 2]))
    await db.submit(run(103, 600, null, [2, 1]))
    await db.submit(run(104, 900, null, [2, 3]))
    const one = await db.board('coop', 'normal', player(1).id)
    assert.equal(one.top.length, 2)
    assert.equal(one.personal.rank, 2)
    assert.deepEqual(one.personal.entry.names, ['Player2', 'Player1'])
    assert.equal((await db.board('coop', 'normal', player(2).id)).personal.rank, 1)
    assert.equal((await db.board('coop', 'normal', player(42).id)).personal, null)
    for (let i = 1; i <= 7; i++) assert.equal(await db.allowed('a'), i <= 6)
    assert.ok(await db.allowed('b'))
  },
)
