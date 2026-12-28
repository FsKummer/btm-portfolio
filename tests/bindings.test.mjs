import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaults, keyLabel, rebind, restoreBindings } from '../src/game/systems/bindings.ts'
import { identifyPad, readPad } from '../src/game/systems/gamepad.ts'

const pad = (buttons, id = 'DualSense', mapping = 'standard') => ({
  id,
  mapping,
  axes: [0, 0],
  buttons: Array.from({ length: 18 }, (_, i) => ({ pressed: buttons.includes(i), value: 0 })),
})

test('binding a used key swaps the slots, including the alternate movement and jump keys', () => {
  const { next, swapped } = rebind(defaults.keyboard, 'strike', 'Space')
  assert.equal(swapped, true)
  assert.equal(next.strike, 'Space')
  assert.equal(next.jumpAlt, 'KeyJ')
  assert.equal(defaults.keyboard.jumpAlt, 'Space')
  const remapped = rebind(next, 'upAlt', 'KeyB')
  assert.equal(remapped.swapped, false)
  assert.equal(remapped.next.upAlt, 'KeyB')
  assert.deepEqual(restoreBindings({ keyboard: remapped.next }).keyboard, remapped.next)
  assert.equal(keyLabel('Digit8'), '8')
  assert.equal(keyLabel('Numpad8'), 'Num 8')
  assert.equal(keyLabel('ShiftLeft'), 'L Shift')
  assert.equal(keyLabel('ArrowRight'), '→')
  assert.equal(keyLabel('Escape'), '')
})

test('invalid and legacy control settings fall back independently for each device', () => {
  assert.deepEqual(restoreBindings(), defaults)
  const standard = rebind(defaults.standard, 'jump', 7).next
  for (const strike of ['Tab', 'KeyL', '', undefined, '__proto__', 1, null]) {
    const keyboard = { ...defaults.keyboard, strike }
    assert.deepEqual(restoreBindings({ keyboard, standard }), { ...defaults, standard })
  }
  for (const pause of [0, -1, 256, '9', null, 1.25]) {
    const arcade = { ...defaults.arcade, pause }
    assert.deepEqual(restoreBindings({ arcade, standard }), { ...defaults, standard })
  }
})

test('remapped pad actions and legends follow physical positions while menus retain confirm and back', () => {
  const bindings = {
    ...defaults,
    standard: { ...defaults.standard, strike: 0, jump: 5, special: 7, throw: 1, right: 3, pause: 8 },
  }
  const sony = identifyPad(pad([]), bindings)
  assert.deepEqual(
    [sony.strike, sony.jump, sony.special, sony.throw, sony.right, sony.pause],
    ['✕', 'R1', 'R2', '○', '△', 'Create'],
  )
  const xbox = identifyPad(pad([], 'Xbox'), bindings)
  assert.deepEqual(
    [xbox.strike, xbox.jump, xbox.special, xbox.throw, xbox.right, xbox.pause],
    ['A', 'RB', 'RT', 'B', 'Y', 'View'],
  )
  const nintendo = identifyPad(pad([], 'Nintendo Switch'), bindings)
  assert.deepEqual([nintendo.strike, nintendo.jump, nintendo.special, nintendo.throw], ['B', 'R', 'ZR', 'A'])
  const controller = pad([0, 1, 3, 5, 8])
  controller.buttons[7].value = 0.8
  const input = readPad(controller, bindings)
  assert.deepEqual(input, {
    x: 1,
    y: 0,
    strike: true,
    jump: true,
    special: true,
    throw: true,
    confirm: true,
    back: true,
    start: true,
  })
  const old = readPad(pad([2, 9, 15]), bindings)
  assert.equal(Object.values(old).some(Boolean), false)
  const held = readPad(controller, bindings, new Set([0, 7, 8]))
  assert.ok(!held.strike && !held.confirm && !held.special && !held.start && held.jump)
  assert.equal(readPad(controller).x, 0)
})

test('a raw stick can use its alternate Start button for an attack without pausing too', () => {
  const raw = pad([7], 'USB Joystick', '')
  const arcade = rebind(defaults.arcade, 'strike', 7).next
  const input = readPad(raw, { ...defaults, arcade })
  assert.ok(input.strike && !input.start)
  assert.equal(identifyPad(raw, { ...defaults, arcade }).strike, '8')
  assert.ok(readPad(raw).start)
})
