import type { DataConnection, Peer } from 'peerjs'
import { isMessage, newCode, type Message } from './protocol.ts'
import { Relay } from './relay.ts'

// Change the channel label when the wire format or simulation becomes incompatible.
const label = 'bitrot-brawl-v1'
const prefix = 'bitrot-'
export type LinkError = 'unsupported' | 'offline' | 'closed' | 'full' | 'lost' | 'invalid'
type Events = {
  listening: (url: string) => void
  connected: () => void
  message: (message: Message) => void
  lag: (stalled: boolean) => void
  failed: (error: LinkError) => void
}

type Channel = DataConnection | Relay

// PeerServer introduces the browsers. Prefer an ordered WebRTC data channel,
// then fall back to a same-origin socket when the two networks cannot connect.
export class GameLink {
  private peer?: Peer
  private channel?: Channel
  private closed = false
  private timer?: number
  private heartbeat?: number
  private lastReceived = 0
  private stalled = false
  private attempts = new Set<() => void>()
  private events: Events

  constructor(events: Events) {
    this.events = events
  }

  async open(invite?: string) {
    if (!window.RTCPeerConnection) return this.fail('unsupported')
    this.timer = window.setTimeout(() => this.fail(invite ? 'closed' : 'offline'), 20000)
    try {
      const { Peer } = await import('peerjs')
      if (this.closed) return
      const code = newCode()
      const peer = new Peer(prefix + code, {
        config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] },
      })
      this.peer = peer
      peer.on('open', () => {
        if (this.closed) return
        if (invite) {
          this.attach(peer.connect(prefix + invite, { label, serialization: 'json', reliable: true }), false)
        } else {
          window.clearTimeout(this.timer)
          this.events.listening(location.origin + location.pathname + '#join=' + code)
        }
      })
      peer.on('connection', (link) => {
        if (
          invite ||
          link.label !== label ||
          link.serialization !== 'json' ||
          !link.reliable ||
          !/^bitrot-[0-9a-f]{32}$/.test(link.peer) ||
          this.attempts.size >= 4
        ) {
          link.close()
          return
        }
        this.attach(link, true)
      })
      peer.on('call', (call) => call.close())
      // A signaling outage after the handshake needn't end a working match.
      peer.on('error', (e) => {
        if (!this.channel && (e.type === 'peer-unavailable' || !this.attempts.size))
          this.fail(e.type === 'peer-unavailable' ? 'closed' : 'offline')
      })
      peer.on('disconnected', () => {
        if (!this.channel) this.fail('offline')
      })
    } catch {
      this.fail('offline')
    }
  }

  private attach(link: DataConnection, hosting: boolean) {
    // Each attempt has its own pair of random IDs, so a third visitor cannot
    // replace either end of an existing tunnel, even with the invitation.
    const me = this.peer!.id.slice(prefix.length)
    const other = link.peer.slice(prefix.length)
    const relay = new Relay(hosting ? me + other : other + me, hosting, {
      open: () => {
        if (!this.attempts.delete(cancel)) return // existing session reconnected
        link.close()
        this.accept(relay, hosting)
      },
      data: (message) => this.receive(relay, message, hosting),
      lost: () => {
        cancel()
        if (this.channel === relay || !hosting) this.fail(this.channel ? 'lost' : 'closed')
      },
    })
    const timer = window.setTimeout(() => relay.connect(), 3500)
    const cancel = () => {
      window.clearTimeout(timer)
      relay.close()
      this.attempts.delete(cancel)
    }
    this.attempts.add(cancel)
    link.on('open', () => {
      if (!this.attempts.has(cancel)) return link.close()
      cancel()
      this.accept(link, hosting)
    })
    const disconnected = () => {
      if (this.channel === link) this.fail('lost')
    }
    link.on('close', disconnected)
    link.on('error', disconnected)
    link.on('data', (data) => {
      if (isMessage(data)) this.receive(link, data, hosting)
    })
  }

  private accept(channel: Channel, hosting: boolean) {
    if (this.closed) return channel.close()
    if (this.channel) {
      channel.send({ type: 'full' })
      channel.close({ flush: true })
      return
    }
    this.channel = channel
    window.clearTimeout(this.timer)
    this.lastReceived = performance.now()
    this.heartbeat = window.setInterval(() => {
      const elapsed = performance.now() - this.lastReceived
      if (elapsed > 8000) return this.fail('lost')
      if (elapsed > 1500 && !this.stalled) {
        this.stalled = true
        this.events.lag(true)
      }
      this.send({ type: 'ping' })
    }, 500)
    if (hosting) this.events.connected()
  }

  private receive(channel: Channel, data: Message, hosting: boolean) {
    if (this.closed || this.channel !== channel) return
    this.lastReceived = performance.now()
    if (this.stalled) {
      this.stalled = false
      this.events.lag(false)
    }
    if (data.type === 'leave') this.fail('lost')
    else if (data.type === 'full' && !hosting) this.fail('full')
    else if (data.type !== 'ping') this.events.message(data)
  }

  send(message: Message) {
    if (this.closed || !this.channel) return
    if ('dataChannel' in this.channel && this.channel.dataChannel?.bufferedAmount > 65536)
      return this.fail('lost')
    this.channel.send(message)
  }

  private fail(reason: LinkError) {
    if (this.closed) return
    this.close()
    this.events.failed(reason)
  }

  close() {
    if (this.closed) return
    this.closed = true
    if (this.channel instanceof Relay || this.channel?.open) this.channel.send({ type: 'leave' })
    this.channel?.close()
    window.clearInterval(this.heartbeat)
    window.clearTimeout(this.timer)
    for (const cancel of this.attempts) cancel()
    this.peer?.destroy()
  }
}
