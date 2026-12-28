import { createServer } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { isMessage } from '../src/game/online/protocol.ts'

// Optional fallback for networks that block peer-to-peer traffic. The browsers
// own the simulation and resume offsets. An instance only pairs live sockets.
const server = createServer((_req, res) => res.writeHead(426).end())
const sockets = new WebSocketServer({
  server,
  maxPayload: 512,
  verifyClient({ origin, req }: Parameters<WebSocket.VerifyClientCallbackSync>[0]) {
    const host = req.headers.host
    return !!host && (origin === 'https://' + host || origin === 'http://' + host)
  },
})

type Client = { socket: WebSocket; side: number; received: number; partner?: WebSocket }
const waiting = new Map<string, Client>()

sockets.on('connection', (socket) => {
  if (sockets.clients.size > 256) return socket.close(1013)
  let key = ''
  let client: Client | undefined
  let count = 0
  let start = Date.now()
  // If the other tab reached a different instance, both retry the rendezvous.
  const timeout = setTimeout(() => {
    if (!client?.partner) socket.close(1013)
  }, 2200)
  const idle = setTimeout(() => socket.terminate(), 15000)
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    clearTimeout(timeout)
    clearTimeout(idle)
    if (waiting.get(key)?.socket === socket) waiting.delete(key)
    client?.partner?.close(1012)
  })
  socket.on('message', (bytes, binary) => {
    if (binary) return socket.close(1003)
    idle.refresh()
    if (Date.now() - start > 1000) {
      count = 0
      start = Date.now()
    }
    if (++count > 300) return socket.close(1008)
    const text = bytes.toString()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      return socket.close(1007)
    }
    if (!client) {
      const { room, side, received } = data ?? {}
      if (
        typeof room !== 'string' ||
        !/^[a-f0-9]{64}$/.test(room) ||
        (side !== 0 && side !== 1) ||
        !Number.isSafeInteger(received) ||
        received < 0
      )
        return socket.close(1008)
      key = room
      const other = waiting.get(key)
      if (other?.side === side) return socket.close(1013)
      client = { socket, side, received }
      if (!other) {
        waiting.set(key, client)
        return
      }
      waiting.delete(key)
      client.partner = other.socket
      other.partner = socket
      socket.send(String(other.received))
      other.socket.send(String(received))
      clearTimeout(timeout)
      return
    }
    if (!client.partner || !isMessage(data)) return socket.close(1008)
    if (client.partner.bufferedAmount > 65536) return socket.close(1013)
    client.partner.send(text)
  })
})

export default server
