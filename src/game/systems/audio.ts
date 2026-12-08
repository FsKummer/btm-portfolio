export type Track = 'insert-coin' | 'voltage-run' | 'rustwater' | 'switchyard' | 'kernel-panic' | 'city-restored'
type Sound = 'select' | 'confirm' | 'swing' | 'hit' | 'hurt' | 'ko' | 'special' | 'jump' | 'slam' | 'win' | 'lose'

class CabinetAudio {
  private ctx?: AudioContext
  private master?: GainNode
  private music?: AudioBufferSourceNode
  private active?: Track
  private track: Track = 'insert-coin'
  private buffers = new Map<Track, Promise<AudioBuffer>>()
  private muted = false
  private paused = false

  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.master = this.ctx.createGain()
        this.master.gain.value = this.muted ? 0 : 0.62
        this.master.connect(this.ctx.destination)
      }
      if (!this.paused && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
      this.startTrack()
    } catch {
      /* The cabinet can run without an audio device. */
    }
  }

  setTrack(track: Track) {
    this.track = track
    this.startTrack()
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.62, this.ctx.currentTime, 0.02)
    if (!muted) this.startTrack()
  }

  hold(paused: boolean) {
    this.paused = paused
    if (!this.ctx) return
    if (paused) void this.ctx.suspend().catch(() => {})
    else {
      void this.ctx.resume().catch(() => {})
      this.startTrack()
    }
  }

  private startTrack() {
    const ctx = this.ctx,
      track = this.track
    if (!ctx || !this.master || this.muted || this.paused || this.active === track) return
    this.active = track
    let buffer = this.buffers.get(track)
    if (!buffer) {
      buffer = fetch('/assets/audio/' + track + '.mp3')
        .then((r) => {
          if (!r.ok) throw new Error('Audio unavailable')
          return r.arrayBuffer()
        })
        .then((raw) => ctx.decodeAudioData(raw))
      this.buffers.set(track, buffer)
    }
    void buffer
      .then((decoded) => {
        if (track !== this.active || !this.master) return
        this.music?.stop()
        this.music?.disconnect()
        const source = ctx.createBufferSource()
        const level = ctx.createGain()
        source.buffer = decoded
        source.loop = true
        level.gain.value = 0.55
        source.connect(level).connect(this.master)
        source.onended = () => level.disconnect()
        source.start()
        this.music = source
      })
      .catch(() => {
        this.buffers.delete(track)
        if (this.active === track) this.active = undefined
      })
  }

  effect(sound: Sound) {
    const ctx = this.ctx
    if (!ctx || !this.master || this.muted || this.paused || ctx.state !== 'running') return
    const now = ctx.currentTime
    const tone = (from: number, to: number, length: number, wave: OscillatorType, volume: number, delay = 0) => {
      const at = now + delay,
        oscillator = ctx.createOscillator(),
        gain = ctx.createGain()
      oscillator.type = wave
      oscillator.frequency.setValueAtTime(from, at)
      oscillator.frequency.exponentialRampToValueAtTime(to, at + length)
      gain.gain.setValueAtTime(0.001, at)
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.001, at + length)
      oscillator.connect(gain).connect(this.master!)
      oscillator.start(at)
      oscillator.stop(at + length)
      oscillator.onended = () => {
        oscillator.disconnect()
        gain.disconnect()
      }
    }
    switch (sound) {
      case 'select':
        tone(480, 700, 0.06, 'square', 0.07)
        break
      case 'confirm':
        tone(420, 700, 0.09, 'square', 0.09)
        tone(720, 1080, 0.13, 'triangle', 0.16, 0.06)
        break
      case 'jump':
        tone(150, 540, 0.14, 'triangle', 0.2)
        break
      case 'swing':
        tone(280, 67, 0.07, 'sawtooth', 0.09)
        break
      case 'hit':
        tone(152, 39, 0.12, 'sawtooth', 0.22)
        tone(760, 190, 0.055, 'square', 0.1)
        break
      case 'hurt':
        tone(210, 43, 0.25, 'square', 0.19)
        break
      case 'ko':
        tone(135, 26, 0.2, 'sawtooth', 0.23)
        break
      case 'slam':
        tone(96, 22, 0.38, 'sawtooth', 0.28)
        break
      case 'special':
        ;[0, 1, 2, 3].forEach((i) => tone(220 + i * 130, 900, 0.13, 'square', 0.09, i * 0.035))
        break
      case 'win':
        ;[523, 659, 784, 1046].forEach((n, i) => tone(n, n, 0.21, 'square', 0.1, i * 0.095))
        break
      case 'lose':
        ;[300, 255, 185, 115].forEach((n, i) => tone(n, n * 0.88, 0.23, 'triangle', 0.2, i * 0.12))
        break
    }
  }
}
export const audio = new CabinetAudio()
