import { neutral } from '../core/combat'
import type { Controls } from '../core/combat'
import { cabinet } from '../store/cabinet'
import { audio } from './audio'
import { defaults, type CombatAction, type Direction } from './bindings'
import { identifyPad, padProfile, pressed, readPad } from './gamepad'
import { seats, type Seat, type Controller } from './team'
import { CombatHaptics } from './haptics'

export type Intent = Direction | 'confirm' | 'back' | 'pause'
const menuKeys: Record<string, Direction> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
}
const attacks = ['strike', 'jump', 'special', 'throw'] as const
type Capture = {
  device: 'keyboard' | 'gamepad'
  accept: (button: string | number | null) => void
}

// Edge and release state belongs to a physical port, including when two pads have the same ID.
class PadReader {
  held = new Set<number>()
  blocked = new Set<number>()
  last = new Set<string>()

  read(pad: Gamepad, seat: Seat, playing: boolean) {
    const { bindings, partnerBindings, dialog } = cabinet.read()
    const map = seat ? partnerBindings : bindings
    const previous = this.held
    this.held = new Set<number>()
    pad.buttons.forEach((button, i) => {
      if (pressed(button)) this.held.add(i)
    })
    for (const button of this.blocked) if (!this.held.has(button)) this.blocked.delete(button)
    const input = readPad(pad, playing ? map : defaults, this.blocked)
    const next = new Set<string>()
    if (input.x < -0.45) next.add('left')
    if (input.x > 0.45) next.add('right')
    if (input.y < -0.45) next.add('up')
    if (input.y > 0.45) next.add('down')
    for (const name of ['confirm', 'back', 'start'] as const) if (input[name]) next.add(name)
    const resume = map[padProfile(pad)].pause
    const menuButton = resume === 0 || resume === 1 || (resume >= 12 && resume <= 15)
    if (dialog === 'pause' && !menuButton && this.held.has(resume) && !this.blocked.has(resume))
      next.add('start')
    const last = this.last
    this.last = next
    const edge = (name: string) => next.has(name) && !last.has(name)
    const button = [...this.held].find((i) => !previous.has(i))
    return { input, edge, button }
  }
}

class ControlsHub {
  private keys = new Set<string>()
  private touch: Controls = { ...neutral }
  private pads: Controls[] = [neutral, neutral]
  private readers = new Map<number, PadReader>()
  readonly haptics = [new CombatHaptics(), new CombatHaptics()]
  private taps = new Set<CombatAction>()
  private capture?: Capture
  private frame = 0

  listen(capture: Capture) {
    this.capture = capture
    return () => {
      this.capture = undefined
    }
  }

  clear() {
    for (const motor of this.haptics) motor.stop()
    this.keys.clear()
    this.taps.clear()
    this.touch = { ...neutral }
    this.pads = [neutral, neutral]
    // A held menu button can have a completely different meaning in a fight.
    for (const reader of this.readers.values()) reader.blocked = new Set(reader.held)
  }

  touchMove(x: number, y: number) {
    this.touch.x = x
    this.touch.y = y
  }
  touchAction(action: CombatAction, value: boolean) {
    if (value && !this.touch[action]) this.taps.add(action)
    this.touch[action] = value
  }

  sample(seat: Seat = 0): Controls {
    const { team, bindings, partnerBindings } = cabinet.read()
    const pad = this.pads[seat]
    if (team && team[seat] !== 'keyboard') return pad
    const map = (seat ? partnerBindings : bindings).keyboard
    const key = (action: Direction | 'jump') =>
      this.keys.has(map[action]) || this.keys.has(map[`${action}Alt`])
    const action = (name: CombatAction) =>
      this.keys.has(map[name]) || pad[name] || this.touch[name] || this.taps.has(name)
    const axes = (a: number, b: number, c: number) =>
      Math.abs(a) >= Math.abs(b) && Math.abs(a) >= Math.abs(c) ? a : Math.abs(b) >= Math.abs(c) ? b : c
    const result = {
      x: axes(Number(key('right')) - Number(key('left')), pad.x, this.touch.x),
      y: axes(Number(key('down')) - Number(key('up')), pad.y, this.touch.y),
      strike: action('strike'),
      throw: action('throw'),
      jump: action('jump') || this.keys.has(map.jumpAlt),
      special: action('special'),
    }
    this.taps.clear()
    return result
  }

  attach(intent: (value: Intent, seat?: Seat) => void) {
    const play = () => cabinet.read().screen === 'play' && !cabinet.read().dialog
    const onKey = (e: KeyboardEvent) => {
      if (this.capture) {
        e.preventDefault()
        if (!e.repeat) {
          if (e.code === 'Escape') this.capture.accept(null)
          else if (this.capture.device === 'keyboard') {
            cabinet.device('keyboard')
            this.capture.accept(e.altKey || e.ctrlKey || e.metaKey ? '' : e.code)
          }
        }
        return
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const target = e.target instanceof HTMLElement ? e.target : null
      if (target?.matches('input,textarea,select,[contenteditable="true"]')) return
      const state = cabinet.read()
      const seat = state.team?.[1] === 'keyboard' ? 1 : 0
      const assigned = !state.team || state.team[seat] === 'keyboard'
      const map = (seat ? state.partnerBindings : state.bindings).keyboard
      if (!state.team && state.device === 'gamepad') this.haptics[0].track([])
      cabinet.device('keyboard')
      if (!e.repeat) audio.unlock()
      const menuKey = menuKeys[e.code] || e.code === 'Space' || e.code === 'Enter'
      const pause = assigned && e.code === map.pause && (play() || (state.dialog === 'pause' && !menuKey))
      if (e.code === 'Escape' || pause) {
        e.preventDefault()
        if (!e.repeat) intent(pause ? 'pause' : 'back')
        return
      }
      if (play()) {
        if (!assigned) return
        if (Object.values(map).includes(e.code)) {
          if (target?.closest('button,a') && (e.code === 'Space' || e.code === 'Enter')) return
          e.preventDefault()
          if (e.repeat) return
          this.keys.add(e.code)
          const attack = e.code === map.jumpAlt ? 'jump' : attacks.find((name) => map[name] === e.code)
          if (attack) this.taps.add(attack)
        }
        return
      }
      const direction = menuKeys[e.code]
      if (direction) {
        e.preventDefault()
        if (!e.repeat && (assigned || state.screen !== 'select' || state.dialog)) intent(direction, seat)
      } else if ((e.code === 'Enter' || e.code === 'Space') && !target?.closest('button,a')) {
        e.preventDefault()
        if (!e.repeat) intent('confirm')
      }
    }
    const onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code)
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (!cabinet.read().team) this.haptics[0].track([])
        cabinet.device('touch')
      }
      audio.unlock()
    }
    const pause = () => {
      this.clear()
      this.capture?.accept(null)
      if (play()) cabinet.dialog('pause')
    }
    const visibility = () => {
      if (document.hidden) {
        pause()
        audio.hold(true)
      } else {
        const { screen, dialog } = cabinet.read()
        audio.hold(
          dialog !== null &&
            (screen === 'play' || screen === 'intro' || screen === 'rescue' || dialog === 'language'),
        )
      }
    }
    let lastPad: Controller | undefined
    const matches = (a: Controller | undefined, b: Controller | undefined) =>
      a?.index === b?.index && a?.id === b?.id && a?.mapping === b?.mapping
    const poll = () => {
      let pads: (Gamepad | null)[] = []
      try {
        pads = Array.from(navigator.getGamepads?.() ?? [])
      } catch {
        /* Embedded browser without gamepad access. */
      }
      const connected = pads.filter((p): p is Gamepad => !!p?.connected)
      const previous = cabinet.read()
      const changed =
        connected.length !== previous.controllers.length ||
        connected.some((p, i) => !matches(p, previous.controllers[i]))
      if (changed) {
        for (const old of previous.controllers) {
          if (connected.some((p) => matches(p, old))) continue
          this.readers.delete(old.index)
          if (this.capture?.device === 'gamepad' && previous.team?.[previous.editorSeat] === old.index)
            this.capture.accept(null)
        }
        cabinet.connected(connected.map(({ index, id, mapping }) => ({ index, id, mapping })))
      }
      const state = cabinet.read()
      const { team, bindings, dialog } = state
      const active = (pad: Gamepad) =>
        pad.buttons.some(pressed) || Math.abs(pad.axes[0]) > 0.19 || Math.abs(pad.axes[1]) > 0.19
      const lead = connected.find(active) ?? connected.find((p) => matches(p, lastPad)) ?? connected[0]
      if (!matches(lead, lastPad)) {
        if (!team && this.capture?.device === 'gamepad') this.capture.accept(null)
        cabinet.controller(lead ? identifyPad(lead, bindings) : null)
        lastPad = lead && { index: lead.index, id: lead.id, mapping: lead.mapping }
      }
      if (team) {
        for (const seat of seats) {
          const pad = connected.find((p) => p.index === team[seat])
          this.haptics[seat].track(pad ? [pad] : [], pad)
        }
      } else {
        this.haptics[0].track(connected, lead && active(lead) ? lead : undefined)
        this.haptics[1].track([])
      }

      const wasPlaying = play()
      const capture = this.capture
      this.pads = [neutral, neutral]
      for (const pad of connected) {
        let reader = this.readers.get(pad.index)
        if (!reader) {
          reader = new PadReader()
          this.readers.set(pad.index, reader)
        }
        const seat = team?.[1] === pad.index ? 1 : 0
        const assigned = team ? team[seat] === pad.index : lead === pad
        const { input, edge, button } = reader.read(pad, seat, wasPlaying)
        if (!assigned || document.hidden) continue
        if (wasPlaying && play()) this.pads[seat] = input
        if (!active(pad)) continue
        cabinet.device('gamepad')
        if (capture) {
          if (capture.device === 'gamepad' && button !== undefined && (!team || seat === state.editorSeat))
            capture.accept(button)
          continue
        }
        // A join or disconnect can change menus halfway through polling both ports.
        if (
          cabinet.read().screen !== state.screen ||
          cabinet.read().dialog !== dialog ||
          (changed && team && (dialog === 'team' || previous.team?.includes(null)))
        )
          continue
        if (button !== undefined) audio.unlock()
        if (edge('start')) intent(wasPlaying || dialog === 'pause' ? 'pause' : 'confirm', seat)
        else if (!wasPlaying) {
          const name = (['left', 'right', 'up', 'down', 'confirm', 'back'] as const).find(edge)
          if (name) intent(name, seat)
        }
      }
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
