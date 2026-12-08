const down = (pad: Gamepad, i: number) => !!(pad.buttons[i]?.pressed || (pad.buttons[i]?.value ?? 0) > 0.5)
const dead = (value = 0) => (Math.abs(value) > 0.19 ? Math.max(-1, Math.min(1, value)) : 0)

export function readPad(pad: Gamepad) {
  const standard = pad.mapping === 'standard'
  const x = Number(down(pad, 15)) - Number(down(pad, 14)) || dead(pad.axes[0])
  const y = Number(down(pad, 13)) - Number(down(pad, 12)) || dead(pad.axes[1])
  return {
    x,
    y,
    strike: down(pad, standard ? 2 : 0),
    jump: down(pad, standard ? 0 : 1),
    special: down(pad, standard ? 1 : 2) || down(pad, 3),
    confirm: down(pad, 0),
    back: down(pad, 1),
    start: down(pad, 9) || (!standard && down(pad, 7)),
  }
}
