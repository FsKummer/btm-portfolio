import foley from '../data/foley.json'

export type Track =
  | 'insert-coin'
  | 'bitrot-brawl'
  | 'midnight-harbor-brawl'
  | 'dock-enforcer'
  | 'black-flag'
  | 'city-restored'
type Foley = keyof typeof foley.cues
type MenuSound = 'select' | 'confirm' | 'win' | 'lose'
type Sound = Foley | 'enemySwing' | MenuSound
type Playing = { track: Track; source: AudioBufferSourceNode; level: GainNode }

const musicLevel = 0.73
const levels: Record<Foley, number> = {
  punch: 0.81,
  heavy: 0.94,
  kick: 0.89,
  swing: 0.38,
  hurt: 0.81,
  ko: 0.39,
  special: 0.71,
  jump: 0.55,
  land: 0.66,
  step: 0.27,
  fall: 0.71,
  slam: 1.0,
}

async function decode(ctx: AudioContext, file: string) {
  const response = await fetch('/assets/audio/' + file)
  if (!response.ok) throw new Error('Audio unavailable: ' + file)
  return ctx.decodeAudioData(await response.arrayBuffer())
}

class CabinetAudio {
  private ctx?: AudioContext
  private master?: GainNode
  private musicBus?: GainNode
  private playing?: Playing
  private track: Track = 'insert-coin'
  private pending?: Track
  private tracks = new Map<Track, Promise<AudioBuffer>>()
  private bank?: AudioBuffer
  private loadingBank = false
  private variants = new Map<Foley, number>()
  private lastSound = new Map<Sound, number>()
  private muted = false
  private paused = false

  unlock() {
    try {
      if (!this.ctx) {
        const ctx = new AudioContext({ latencyHint: 'interactive' })
        this.ctx = ctx
        this.master = ctx.createGain()
        this.master.gain.value = this.muted ? 0 : 0.85
        this.musicBus = ctx.createGain()
        this.musicBus.gain.value = musicLevel
        this.musicBus.connect(this.master)
        const limiter = ctx.createDynamicsCompressor()
        limiter.threshold.value = -6
        limiter.knee.value = 4
        limiter.ratio.value = 5
        limiter.attack.value = 0.003
        limiter.release.value = 0.085
        this.master.connect(limiter).connect(ctx.destination)
      }
      if (!this.paused && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
      this.loadBank()
      this.startTrack()
    } catch {
      /* The cabinet can run without an audio device. */
    }
  }

  setTrack(track: Track) {
    if (this.track === track) return
    this.track = track
    this.startTrack()
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.015)
    if (!muted) {
      this.loadBank()
      this.startTrack()
    }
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

  private loadBank() {
    if (!this.ctx || this.bank || this.loadingBank || this.muted) return
    this.loadingBank = true
    void decode(this.ctx, 'street-foley.wav')
      .then((buffer) => {
        this.bank = buffer
      })
      .catch(() => {
        /* A later gesture can retry. Don't play a hit after its animation. */
      })
      .finally(() => {
        this.loadingBank = false
      })
  }

  private startTrack() {
    const ctx = this.ctx,
      bus = this.musicBus,
      track = this.track
    if (!ctx || !bus || this.muted || this.paused || this.playing?.track === track || this.pending === track)
      return
    this.pending = track
    let buffer = this.tracks.get(track)
    if (!buffer) {
      buffer = decode(ctx, track + '.mp3')
      this.tracks.set(track, buffer)
      // Decoded stereo stage loops are several MB each on a phone.
      if (this.tracks.size > 2) this.tracks.delete(this.tracks.keys().next().value!)
    }
    void buffer
      .then((decoded) => {
        if (this.pending !== track) return
        this.pending = undefined
        if (this.track !== track || this.muted || this.paused) return
        const now = ctx.currentTime,
          fade = 0.105
        const source = ctx.createBufferSource(),
          level = ctx.createGain()
        source.buffer = decoded
        source.loop = true
        // The two street songs have 32 bars at 128 BPM, followed by MP3 padding.
        if (track === 'bitrot-brawl' || track === 'midnight-harbor-brawl') source.loopEnd = 60
        source.connect(level).connect(bus)
        source.onended = () => {
          source.disconnect()
          level.disconnect()
        }
        level.gain.setValueAtTime(0, now)
        level.gain.linearRampToValueAtTime(1, now + fade)
        source.start(now)
        const old = this.playing
        if (old) {
          old.level.gain.cancelScheduledValues(now)
          old.level.gain.setValueAtTime(old.level.gain.value, now)
          old.level.gain.linearRampToValueAtTime(0, now + fade)
          old.source.stop(now + fade)
        }
        this.playing = { track, source, level }
      })
      .catch(() => {
        if (this.tracks.get(track) === buffer) this.tracks.delete(track)
        if (this.pending === track) this.pending = undefined
      })
  }

  effect(sound: Sound, screenPan = 0) {
    const ctx = this.ctx,
      output = this.master
    if (!ctx || !output || this.muted || this.paused || ctx.state !== 'running') return
    if (sound === 'select' || sound === 'confirm' || sound === 'win' || sound === 'lose') {
      this.menuTone(ctx, output, sound)
      return
    }
    if (!this.bank) return
    const now = ctx.currentTime
    // A single sweeping hit can connect with four enemies on the same physics frame.
    if (now - (this.lastSound.get(sound) ?? -1) < 0.035) return
    this.lastSound.set(sound, now)
    const cue = sound === 'enemySwing' ? 'swing' : sound
    const cuts = foley.cues[cue]
    const variant = this.variants.get(cue) ?? 0
    const [start, frames] = cuts[variant]
    this.variants.set(cue, (variant + 1) % cuts.length)
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner()
    source.buffer = this.bank
    source.playbackRate.value = sound === 'enemySwing' ? 0.87 : 1
    gain.gain.value = sound === 'enemySwing' ? 0.25 : levels[cue]
    pan.pan.value = 0.55 * Math.max(-1, Math.min(1, screenPan))
    source.connect(gain).connect(pan).connect(output)
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      pan.disconnect()
    }
    source.start(now, start / foley.rate, frames / foley.rate)
    if (this.musicBus && (sound === 'heavy' || sound === 'kick' || sound === 'slam' || sound === 'hurt')) {
      const level = this.musicBus.gain
      level.cancelScheduledValues(now)
      level.setValueAtTime(level.value, now)
      level.linearRampToValueAtTime(0.5, now + 0.01)
      level.setTargetAtTime(musicLevel, now + 0.065, 0.055)
    }
  }

  private menuTone(ctx: AudioContext, output: GainNode, sound: MenuSound) {
    const notes = { select: [76], confirm: [69, 76], win: [72, 79, 84], lose: [55, 51, 47] }
    const spacing = sound === 'lose' ? 0.12 : 0.058
    notes[sound].forEach((note, index) => {
      const at = ctx.currentTime + index * spacing
      const length = sound === 'select' ? 0.065 : 0.16
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      osc.type = sound === 'select' ? 'square' : 'triangle'
      osc.frequency.value = 440 * 2 ** ((note - 69) / 12)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(sound === 'select' ? 0.065 : 0.16, at + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
      osc.connect(gain).connect(output)
      osc.start(at)
      osc.stop(at + length)
      osc.onended = () => {
        osc.disconnect()
        gain.disconnect()
      }
    })
  }
}
export const audio = new CabinetAudio()
