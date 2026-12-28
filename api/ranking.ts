import type { IncomingMessage, ServerResponse } from 'node:http'
import { Redis } from '@upstash/redis'
import { difficulties, type Difficulty } from '../src/game/data/difficulty.ts'
import { validId } from '../src/game/ranking/board.ts'
import { verify } from '../server/replay.ts'
import { rankings } from '../server/rankings.ts'

const maxBytes = 1_500_000
async function body(request: IncomingMessage) {
  if (Number(request.headers['content-length']) > maxBytes) return
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    if ((size += chunk.length) > maxBytes) return
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return
  }
}

export default async function ranking(request: IncomingMessage, response: ServerResponse) {
  const send = (status: number, result: unknown = {}) => {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' })
    response.end(JSON.stringify(result))
  }
  const { KV_REST_API_URL: url, KV_REST_API_TOKEN: token, VERCEL_ENV } = process.env
  if (!url || !token) return send(503)
  const env =
    VERCEL_ENV === 'production'
      ? 'production'
      : process.env.BRAWL_RANK_NAMESPACE || VERCEL_ENV || 'development'
  const db = rankings(
    new Redis({
      url,
      token,
      automaticDeserialization: false,
      retry: false,
      signal: () => AbortSignal.timeout(4000),
    }),
    'brawl:v1:' + env,
  )
  try {
    if (request.method === 'GET') {
      const query = new URL(request.url ?? '/', 'http://local').searchParams
      const mode = query.get('mode')
      const difficulty = query.get('difficulty') as Difficulty
      const player = request.headers['x-player']
      if (!validId(player) || (mode !== 'solo' && mode !== 'coop') || !difficulties.includes(difficulty))
        return send(400)
      return send(200, await db.board(mode, difficulty, player))
    }
    if (request.method !== 'POST') return send(405)
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') return send(415)
    if (request.headers['sec-fetch-site'] === 'cross-site') return send(403)
    const address = VERCEL_ENV ? request.headers['x-vercel-forwarded-for'] : request.socket.remoteAddress
    if (!(await db.allowed(String(address ?? 'local')))) return send(429)
    const result = verify(await body(request))
    if (!result) return send(422)
    return (await db.submit(result)) ? send(200, { saved: true }) : send(409)
  } catch {
    // Quota exhaustion, missing credentials and timeouts must never block play.
    return send(503)
  }
}
