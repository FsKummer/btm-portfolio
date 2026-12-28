import { readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync(new URL('../../src/game/data/foley.json', import.meta.url), 'utf8'))

// Observe real decoding, sample offsets and output without replacing the Web Audio engine.
export async function observeAudio(page) {
  await page.addInitScript(({ rate, cues }) => {
    const files = new WeakMap()
    const cuts = new Map(Object.entries(cues).flatMap(([cue, ranges]) => ranges.map(([offset]) => [offset, cue])))
    const tracks = [],
      story = [],
      speaking = new Set(),
      loopSeconds = {},
      effects = new Set()
    let bankReady = false
    const arrayBuffer = Response.prototype.arrayBuffer
    Response.prototype.arrayBuffer = async function () {
      const bytes = await arrayBuffer.call(this)
      files.set(bytes, this.url.split('/assets/audio/')[1])
      return bytes
    }
    const decode = BaseAudioContext.prototype.decodeAudioData
    BaseAudioContext.prototype.decodeAudioData = function (bytes, ...rest) {
      const file = files.get(bytes)
      const decoded = decode.call(this, bytes, ...rest)
      return decoded.then((buffer) => {
        files.set(buffer, file)
        if (file === 'arcade-foley.wav') bankReady = true
        return buffer
      })
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const file = files.get(this.buffer)
      if (this.loop && file) {
        tracks.push(file)
        loopSeconds[file] = (this.loopEnd || this.buffer.duration) - this.loopStart
      }
      if (file?.startsWith('story/')) {
        story.push(file)
        speaking.add(this)
        this.addEventListener('ended', () => speaking.delete(this), { once: true })
      }
      if (file === 'arcade-foley.wav') effects.add(cuts.get(Math.round((args[1] || 0) * rate)))
      return start.apply(this, args)
    }
    let meter
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...args) {
      if (to === this.context.destination) {
        meter = this.context.createAnalyser()
        connect.call(this, meter)
      }
      return connect.call(this, to, ...args)
    }
    window.cabinetAudioTest = {
      tracks,
      story,
      speaking,
      loopSeconds,
      effects,
      bankReady: () => bankReady,
      state: () => meter?.context.state,
      peak: () => {
        if (!meter) return 0
        const samples = new Float32Array(meter.fftSize)
        meter.getFloatTimeDomainData(samples)
        return samples.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0)
      },
    }
  }, manifest)
}
