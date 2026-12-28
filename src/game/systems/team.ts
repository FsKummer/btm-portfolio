import { identifyPad, type PadLayout } from './gamepad.ts'
import type { Bindings } from './bindings.ts'

export const seats = [0, 1] as const
export type Seat = (typeof seats)[number]
export type Port = number | 'keyboard' | null
export type Team = [Port, Port]
export type Controller = Pick<Gamepad, 'id' | 'index' | 'mapping'>
export type Profiles = {
  controllers: Controller[]
  team: Team | null
  device: 'keyboard' | 'gamepad' | 'touch'
  bindings: Bindings
  partnerBindings: Bindings
  padLayout: PadLayout | null
}

export function initialTeam(pads: Controller[]): Team {
  return pads.length > 1 ? [pads[0].index, pads[1].index] : ['keyboard', pads[0]?.index ?? null]
}

// An index distinguishes two identical controllers. Never share one port between seats.
export function assign(team: Team, seat: Seat, port: Port): Team {
  const next: Team = [...team]
  const other = seat === 0 ? 1 : 0
  if (port !== null && team[other] === port) next[other] = team[seat]
  next[seat] = port
  return next
}

export function reconnect(team: Team, pads: Controller[]): Team {
  const next: Team = [...team]
  for (const seat of seats) {
    if (team[seat] === 'keyboard' || pads.some((p) => p.index === team[seat])) continue
    next[seat] = pads.find((p) => !next.includes(p.index))?.index ?? null
  }
  return next
}

export function profileFor(state: Profiles, seat: Seat) {
  const bindings = seat ? state.partnerBindings : state.bindings
  if (!state.team) return { device: state.device, bindings, padLayout: state.padLayout }
  const port = state.team[seat]
  const pad = state.controllers.find((p) => p.index === port)
  return {
    device: port === 'keyboard' ? ('keyboard' as const) : ('gamepad' as const),
    bindings,
    padLayout: pad ? identifyPad(pad, bindings) : null,
  }
}
