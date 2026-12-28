export const actions = ['strike', 'jump', 'special', 'throw', 'pause'] as const
export const directions = ['up', 'left', 'down', 'right'] as const
export type Direction = (typeof directions)[number]
export type Action = (typeof actions)[number] | Direction
export type CombatAction = Exclude<(typeof actions)[number], 'pause'>
export type KeySlot = Action | `${Direction | 'jump'}Alt`
export type KeyMap = Record<KeySlot, string>
export type PadMap = Record<Action, number>
export type Bindings = { keyboard: KeyMap; standard: PadMap; arcade: PadMap }

const dpad = { up: 12, down: 13, left: 14, right: 15 }
export const defaults: Bindings = {
  keyboard: {
    up: 'KeyW',
    left: 'KeyA',
    down: 'KeyS',
    right: 'KeyD',
    upAlt: 'ArrowUp',
    leftAlt: 'ArrowLeft',
    downAlt: 'ArrowDown',
    rightAlt: 'ArrowRight',
    strike: 'KeyJ',
    jump: 'KeyK',
    jumpAlt: 'Space',
    special: 'KeyL',
    throw: 'KeyI',
    pause: 'KeyP',
  },
  standard: { ...dpad, strike: 2, jump: 0, special: 1, throw: 3, pause: 9 },
  arcade: { ...dpad, strike: 0, jump: 1, special: 2, throw: 3, pause: 9 },
}

const labels: Record<string, string> = {
  ArrowUp: '↑',
  ArrowLeft: '←',
  ArrowDown: '↓',
  ArrowRight: '→',
  ShiftLeft: 'L Shift',
  ShiftRight: 'R Shift',
  Backspace: 'Bksp',
  Delete: 'Del',
  Insert: 'Ins',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Home: 'Home',
  End: 'End',
  Space: 'Space',
  Enter: 'Enter',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
  IntlBackslash: '<',
  IntlRo: 'Ro',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  NumpadEnter: 'Num ↵',
  NumpadComma: 'Num ,',
}

// Use physical codes throughout so shifted characters and key repeats don't change the mapping.
export function keyLabel(code: string) {
  if (Object.hasOwn(labels, code)) return labels[code]
  if (/^(Key[A-Z]|Digit[0-9])$/.test(code)) return code.at(-1)!
  if (/^Numpad[0-9]$/.test(code)) return 'Num ' + code.at(-1)
  return ''
}

export function rebind<T extends Record<string, string | number>>(map: T, slot: keyof T, value: T[keyof T]) {
  const next = { ...map }
  const other = (Object.keys(map) as (keyof T)[]).find((key) => map[key] === value && key !== slot)
  if (other) next[other] = map[slot]
  next[slot] = value
  return { next, swapped: !!other }
}

// Reject corrupt or overlapping assignments per device without losing the rest of the save.
function restore<T extends Record<string, string | number>>(map: unknown, fallback: T): T {
  if (!map || typeof map !== 'object') return fallback
  const result = { ...fallback }
  for (const slot of Object.keys(fallback) as (keyof T)[]) {
    const value = (map as T)[slot]
    if (typeof fallback[slot] === 'string') {
      if (typeof value !== 'string' || !keyLabel(value)) return fallback
    } else if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 255) {
      return fallback
    }
    result[slot] = value
  }
  const codes = Object.values(result)
  return new Set(codes).size === codes.length ? result : fallback
}

export function restoreBindings(data?: Partial<Bindings> | null): Bindings {
  return {
    keyboard: restore(data?.keyboard, defaults.keyboard),
    standard: restore(data?.standard, defaults.standard),
    arcade: restore(data?.arcade, defaults.arcade),
  }
}
