import { isMessage, type Message } from './protocol.ts'

// Function lifetimes can be shorter than a campaign. On reconnect both browsers
// report how many messages they applied and resend only the missing suffix.
export class Relay {
  private socket?: WebSocket
  private stopped = false
  private paired = false
  private received = 0
  private sent = 0
  private history: string[] = []
  private retry?: number
  private delay = 150
  private deadline = performance.now() + 13000
  private room: string
  private side: number
  private events: { open: () => void; data: (message: Message) => void; lost: () => void }

  constructor(room: string, hosting: boolean, events: Relay['events']) {
    this.room = room
    this.side = hosting ? 0 : 1
    this.events = events
  }

  connect() {
    if (this.stopped) return
    const socket = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/relay',
    )
    this.socket = socket
    const pending = window.setTimeout(() => socket.close(), 4500)
    socket.onopen = () => {
      socket.send(JSON.stringify({ room: this.room, side: this.side, received: this.received }))
    }
    socket.onmessage = ({ data }) => {
      if (this.stopped) return
      if (!this.paired) {
        const offset = Number(data)
        const missing = this.sent - offset
        if (!Number.isSafeInteger(offset) || missing < 0 || missing > this.history.length)
          return this.events.lost()
        window.clearTimeout(pending)
        this.paired = true
        this.delay = 150
        for (const text of this.history.slice(this.history.length - missing)) socket.send(text)
        this.events.open()
        return
      }
      const packet = JSON.parse(data)
      if (!isMessage(packet)) return this.events.lost()
      this.received++
      this.events.data(packet)
    }
    socket.onclose = () => {
      window.clearTimeout(pending)
      if (this.stopped) return
      if (this.paired) this.deadline = performance.now() + 7500
      this.paired = false
      if (performance.now() >= this.deadline) return this.events.lost()
      this.retry = window.setTimeout(() => this.connect(), this.delay + Math.random() * 100)
      this.delay = Math.min(1200, this.delay * 2)
    }
  }

  send(message: Message) {
    const text = JSON.stringify(message)
    this.history.push(text)
    this.sent++
    if (this.history.length > 640) this.history.shift()
    if (!this.paired || this.socket?.readyState !== WebSocket.OPEN) return
    if (this.socket.bufferedAmount > 65536) this.socket.close()
    else this.socket.send(text)
  }

  close() {
    this.stopped = true
    window.clearTimeout(this.retry)
    this.socket?.close()
  }
}
