import { createHash } from 'node:crypto'
import type { Redis } from '@upstash/redis'
import type { Difficulty } from '../src/game/data/difficulty.ts'
import type { Board, Mode } from '../src/game/ranking/board.ts'
import type { verify } from './replay.ts'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')

// Best score per player or pair. Each participant can look up their strongest
// team without publishing identifiers. Update the score and the row together.
const save = `
local ranks, entries, best, receipt = unpack(KEYS)
local team, value, row = unpack(ARGV)
local prior = redis.call('GET', receipt)
if prior then return prior == team and 1 or 0 end
local previous = redis.call('ZSCORE', ranks, team)
if not previous or tonumber(value) > tonumber(previous) then
  redis.call('ZADD', ranks, value, team)
  redis.call('HSET', entries, team, row)
  for j = 4, #ARGV do
    local winner = redis.call('HGET', best, ARGV[j])
    if not winner or tonumber(redis.call('ZSCORE', ranks, winner)) < tonumber(value) then
      redis.call('HSET', best, ARGV[j], team)
    end
  end
  -- Only the duplicate-submission guard expires. Rankings have no TTL.
  redis.call('SET', receipt, team, 'EX', 2592000)
end
return 1`

const read = `
local ids = redis.call('ZREVRANGE', KEYS[1], 0, 99)
if #ids == 0 then return {0} end
local rows = redis.call('HMGET', KEYS[2], unpack(ids))
local mine = redis.call('HGET', KEYS[3], ARGV[1])
local rank = mine and redis.call('ZREVRANK', KEYS[1], mine)
if rank and rank >= 100 then table.insert(rows, redis.call('HGET', KEYS[2], mine)) end
table.insert(rows, 1, rank and rank + 1 or 0)
return rows`

const count = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('EXPIRE', KEYS[1], 60) end
return hits`

export function rankings(redis: Pick<Redis, 'eval'>, namespace: string) {
  const keys = (mode: Mode, difficulty: Difficulty) => {
    const base = [namespace, mode, difficulty].join(':')
    return [base, base + ':rows', base + ':best']
  }
  return {
    async allowed(ip: string) {
      const attempts = await redis.eval<[], number>(count, [namespace + ':limit:' + hash(ip)], [])
      return attempts <= 6
    },
    async submit({ entry, players, digest, difficulty }: NonNullable<ReturnType<typeof verify>>) {
      const ids = players.map(hash).sort()
      const team = hash(ids.join('/'))
      const mode = ids.length === 2 ? 'coop' : 'solo'
      // One point outranks every possible time bonus. Break ties by clear, then speed.
      const value = entry.score * 1_000_000 + (entry.time === null ? 0 : 500_000 - entry.time)
      const saved = await redis.eval(
        save,
        [...keys(mode, difficulty), namespace + ':run:' + digest],
        [team, value, JSON.stringify(entry), ...ids],
      )
      return saved === 1
    },
    async board(mode: Mode, difficulty: Difficulty, player: string): Promise<Board> {
      const [rank, ...rows] = await redis.eval<[string], [number, ...string[]]>(
        read,
        keys(mode, difficulty),
        [hash(player)],
      )
      const top = rows.slice(0, 100).map((row) => JSON.parse(row))
      return {
        top,
        personal: rank ? { rank, entry: rank > 100 ? JSON.parse(rows[100]) : top[rank - 1] } : null,
      }
    },
  }
}
