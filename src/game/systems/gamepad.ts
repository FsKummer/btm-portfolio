import { defaults, type Bindings, type PadMap } from './bindings.ts'

// Physical legends, in Gamepad API index order. Menu buttons always use their original positions.
const sony = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3']
const xbox = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS']
const dpad = ['D↑', 'D↓', 'D←', 'D→']
const padLayouts = {
  dualsense: {
    name: 'DualSense',
    buttons: [...sony.slice(0, 8), 'Create', ...sony.slice(9), ...dpad, 'PS', 'Touchpad'],
  },
  playstation: { name: 'PlayStation', buttons: [...sony, ...dpad, 'PS', 'Touchpad'] },
  xbox: { name: 'Xbox', buttons: [...xbox, ...dpad, 'Xbox'] },
  nintendo: {
    name: 'Nintendo Switch',
    buttons: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', ...dpad, 'Home'],
  },
  arcade: { name: '', buttons: [] as string[] },
  standard: { name: '', buttons: [...xbox, ...dpad] },
}

function padFamily({ id, mapping }: Pick<Gamepad, 'id' | 'mapping'>): keyof typeof padLayouts {
  // Chromium appends Vendor/Product, Firefox prefixes hex IDs and some platforms only give a name.
  const sonyId = /054c\b/i.test(id)
  if (/dual[\s-]?sense|\bps5\b/i.test(id) || (sonyId && /0ce6|0df2/i.test(id))) return 'dualsense'
  if (sonyId || /playstation|dual[\s-]?shock|\bps[34]\b|\bsony\b|^wireless controller$/i.test(id))
    return 'playstation'
  if (mapping !== 'standard') return 'arcade'
  if (/057e\b|nintendo|switch pro|joy-con/i.test(id)) return 'nintendo'
  if (/045e\b|xbox|xinput/i.test(id)) return 'xbox'
  return 'standard'
}

export const padProfile = (pad: Pick<Gamepad, 'mapping'>): 'standard' | 'arcade' =>
  pad.mapping === 'standard' ? 'standard' : 'arcade'

export function padLabels(buttons: string[], map: PadMap) {
  const label = (index: number) => buttons[index] ?? String(index + 1)
  return {
    strike: label(map.strike),
    jump: label(map.jump),
    special: label(map.special),
    throw: label(map.throw),
    pause: label(map.pause),
    up: label(map.up),
    down: label(map.down),
    left: label(map.left),
    right: label(map.right),
  }
}

export function identifyPad(pad: Pick<Gamepad, 'id' | 'mapping'>, bindings = defaults) {
  const layout = padLayouts[padFamily(pad)]
  const profile = padProfile(pad)
  let buttons = layout.buttons
  if (profile === 'arcade') {
    // Raw sticks have numbered buttons. Some Sony drivers expose the face buttons in raw order.
    buttons = layout.name ? ['□', '✕', '○', '△', ...sony.slice(4), ...dpad] : []
    buttons[9] = 'Start'
  }
  return {
    name: layout.name,
    profile,
    buttons,
    confirm: buttons[0] ?? '1',
    back: buttons[1] ?? '2',
    ...padLabels(buttons, bindings[profile]),
  }
}

export type PadLayout = ReturnType<typeof identifyPad>
export const defaultPad = identifyPad({ id: '', mapping: 'standard' })

export const pressed = (button: GamepadButton) => button.pressed || button.value > 0.5
const dead = (value = 0) => (Math.abs(value) > 0.19 ? Math.max(-1, Math.min(1, value)) : 0)

export function readPad(pad: Gamepad, bindings: Bindings = defaults, blocked?: Set<number>) {
  const profile = padProfile(pad)
  const map = bindings[profile]
  const down = (i: number) => !!pad.buttons[i] && !blocked?.has(i) && pressed(pad.buttons[i])
  const x = Number(down(map.right)) - Number(down(map.left)) || dead(pad.axes[0])
  const y = Number(down(map.down)) - Number(down(map.up)) || dead(pad.axes[1])
  // Some arcade sticks expose Start as button 7. Never let it perform two actions.
  const altStart = profile === 'arcade' && map.pause === 9 && down(7) && !Object.values(map).includes(7)
  return {
    x,
    y,
    strike: down(map.strike),
    throw: down(map.throw),
    jump: down(map.jump),
    special: down(map.special),
    confirm: down(0),
    back: down(1),
    start: down(map.pause) || altStart,
  }
}
