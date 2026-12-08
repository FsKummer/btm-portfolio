import { neutral } from '../core/combat'
import type { Controls } from '../core/combat'
import { cabinet } from '../store/cabinet'
import { audio } from './audio'
import { readPad } from './gamepad'

export type Intent = 'left' | 'right' | 'up' | 'down' | 'confirm' | 'back' | 'pause'
type Action = 'strike' | 'jump' | 'special'
const gameKeys: Record<string, Action> = { KeyJ: 'strike', KeyK: 'jump', Space: 'jump', KeyL: 'special' }
const directions: Record<string, Intent> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
}
class ControlsHub {
  private keys = new Set<string>()
  private touch: Controls = { ...neutral }
  private pad: Controls = { ...neutral }
  private taps = new Set<Action>()
  private last = new Set<string>()
  private blocked = new Set<string>()
  private frame = 0

  clear() {
    this.keys.clear()
    this.taps.clear()
    this.touch = { ...neutral }
    this.pad = { ...neutral }
    this.blocked = new Set(this.last)
  }

  touchMove(x: number, y: number) {
    this.touch.x = x
    this.touch.y = y
  }
  touchAction(action: Action, value: boolean) {
    if (value && !this.touch[action]) this.taps.add(action)
    this.touch[action] = value
  }

  sample(): Controls {
    const key = (...codes: string[]) => codes.some((code) => this.keys.has(code))
    const axes = (a: number, b: number, c: number) =>
      Math.abs(a) >= Math.abs(b) && Math.abs(a) >= Math.abs(c) ? a : Math.abs(b) >= Math.abs(c) ? b : c
    const result = {
      x: axes(Number(key('KeyD', 'ArrowRight')) - Number(key('KeyA', 'ArrowLeft')), this.pad.x, this.touch.x),
      y: axes(Number(key('KeyS', 'ArrowDown')) - Number(key('KeyW', 'ArrowUp')), this.pad.y, this.touch.y),
      strike: key('KeyJ') || this.pad.strike || this.touch.strike || this.taps.has('strike'),
      jump: key('KeyK', 'Space') || this.pad.jump || this.touch.jump || this.taps.has('jump'),
      special: key('KeyL') || this.pad.special || this.touch.special || this.taps.has('special'),
    }
    this.taps.clear()
    return result
  }

  attach(intent: (value: Intent) => void) {
    const play = () => cabinet.read().screen === 'play' && !cabinet.read().dialog
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const target = e.target instanceof HTMLElement ? e.target : null
      if (target?.matches('input,textarea,select,[contenteditable="true"]')) return
      cabinet.device('keyboard')
      if (!e.repeat) audio.unlock()
      if (e.code === 'Escape' || (e.code === 'KeyP' && cabinet.read().screen === 'play')) {
        e.preventDefault()
        if (!e.repeat) intent(e.code === 'Escape' ? 'back' : 'pause')
        return
      }
      if (play()) {
        if (e.code in gameKeys || e.code in directions) {
          if (target?.closest('button,a') && (e.code === 'Space' || e.code === 'Enter')) return
          e.preventDefault()
          this.keys.add(e.code)
          if (!e.repeat && gameKeys[e.code]) this.taps.add(gameKeys[e.code])
        }
        return
      }
      const direction = directions[e.code]
      if (direction) {
        e.preventDefault()
        if (!e.repeat) intent(direction)
      } else if ((e.code === 'Enter' || e.code === 'Space') && !target?.closest('button,a')) {
        e.preventDefault()
        if (!e.repeat) intent('confirm')
      }
    }
    const onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code)
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') cabinet.device('touch')
      audio.unlock()
    }
    const pause = () => {
      this.clear()
      if (play()) cabinet.dialog('pause')
    }
    const visibility = () => {
      if (document.hidden) {
        pause()
        audio.hold(true)
      } else audio.hold(cabinet.read().screen === 'play' && cabinet.read().dialog !== null)
    }
    const poll = () => {
      let pads: (Gamepad | null)[] = []
      try {
        pads = Array.from(navigator.getGamepads?.() ?? [])
      } catch {
        /* Embedded browser without gamepad access. */
      }
      const all = pads.filter((p): p is Gamepad => p !== null && p.connected).map(readPad)
      const active = all.find((p) => Object.values(p).some(Boolean))
      const next = new Set<string>()
      if (active) {
        cabinet.device('gamepad')
        if (active.x < -0.45) next.add('left')
        if (active.x > 0.45) next.add('right')
        if (active.y < -0.45) next.add('up')
        if (active.y > 0.45) next.add('down')
        for (const name of ['strike', 'jump', 'special', 'confirm', 'back', 'start'] as const)
          if (active[name]) next.add(name)
      }
      for (const name of this.blocked) if (!next.has(name)) this.blocked.delete(name)
      const edge = (name: string) => next.has(name) && !this.last.has(name) && !this.blocked.has(name)
      const wasPlaying = play()
      if (active && !document.hidden) {
        if ([...next].some(edge)) audio.unlock()
        if (edge('start')) intent(wasPlaying || cabinet.read().dialog === 'pause' ? 'pause' : 'confirm')
        else if (!wasPlaying) {
          for (const name of ['left', 'right', 'up', 'down', 'confirm', 'back'] as const)
            if (edge(name)) intent(name)
        }
        if (!wasPlaying && play()) next.forEach((name) => this.blocked.add(name))
      }
      this.pad =
        active && play()
          ? {
              x: active.x,
              y: active.y,
              strike: active.strike && !this.blocked.has('strike'),
              jump: active.jump && !this.blocked.has('jump'),
              special: active.special && !this.blocked.has('special'),
            }
          : { ...neutral }
      this.last = next
      this.frame = requestAnimationFrame(poll)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', pause)
    window.addEventListener('pointerdown', onPointer, { capture: true })
    document.addEventListener('visibilitychange', visibility)
    this.frame = requestAnimationFrame(poll)
    return () => {
      cancelAnimationFrame(this.frame)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', pause)
      window.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('visibilitychange', visibility)
      this.clear()
    }
  }
}
export const controls = new ControlsHub()
