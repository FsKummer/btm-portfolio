import { useState } from 'react'
import type { Device, cabinet } from '../../game/store/cabinet'
import { defaults, directions, keyLabel } from '../../game/systems/bindings'
import { defaultPad, padLabels } from '../../game/systems/gamepad'
import { profileFor, seats, type Seat } from '../../game/systems/team'
import { useLanguage } from './useLanguage'
import { CustomizeButton } from './ControlEditor'
import { Icon } from './Icon'
import { PadButton } from './PadButton'

const modes: Device[] = ['keyboard', 'gamepad', 'touch']
type Props = { state: ReturnType<typeof cabinet.read>; compact?: boolean }
export function ControlDeck({ state, compact = false }: Props) {
  const [seat, setSeat] = useState<Seat>(0)
  const { device, padLayout, bindings } = profileFor(state, seat)
  const [chosen, setChosen] = useState<Device>()
  const mode = chosen ?? device
  const { t } = useLanguage()
  const c = t.controls
  const keys = bindings.keyboard
  const pad = padLayout ?? { ...defaultPad, ...padLabels(defaultPad.buttons, bindings.standard) }
  const padMap = bindings[pad.profile]
  const defaultMove = directions.every((d) => padMap[d] === defaults[pad.profile][d])
  const binds = {
    keyboard: [
      directions.map((d) => keyLabel(keys[d])),
      [keyLabel(keys.strike)],
      [keyLabel(keys.jump)],
      [keyLabel(keys.special)],
      [keyLabel(keys.throw)],
    ],
    gamepad: [
      defaultMove ? ['D-PAD'] : directions.map((d) => pad[d]),
      [pad.strike],
      [pad.jump],
      [pad.special],
      [pad.throw],
    ],
    touch: c.buttons.map((key) => [key]),
  }[mode]
  const arrows = directions.every((d) => keys[`${d}Alt`] === defaults.keyboard[`${d}Alt`])
  const direction = {
    keyboard: arrows ? c.arrows : directions.map((d) => keyLabel(keys[`${d}Alt`])).join(' '),
    gamepad: c.stick,
    touch: c.slide,
  }[mode]
  const strike = binds[1][0]
  const shapes: Record<string, string> = {
    '□': c.shapes.square,
    '✕': c.shapes.cross,
    '○': c.shapes.circle,
    '△': c.shapes.triangle,
  }
  const tips = [direction, c.hold, c.kick(shapes[strike] ?? strike), c.area, c.weapons]
  return (
    <section className={'control-deck' + (compact ? ' compact' : '')} aria-label={c.reference}>
      <div className="deck-head">
        <h2>
          <Icon name="stick" />
          {c.deck}
        </h2>
        <div className="device-tabs" aria-label={c.scheme}>
          {state.team
            ? seats.map((i) => {
                const p = profileFor(state, i)
                return (
                  <button
                    key={i}
                    type="button"
                    data-seat={i}
                    aria-pressed={i === seat}
                    onClick={() => setSeat(i)}
                  >
                    {i + 1}P <Icon name={p.device} /> {p.padLayout?.name || c[p.device]}
                  </button>
                )
              })
            : modes.map((m) => (
                <button
                  type="button"
                  data-nav={compact || undefined}
                  key={m}
                  aria-pressed={mode === m}
                  onClick={() => setChosen(m === device ? undefined : m)}
                >
                  <Icon name={m} />
                  {c[m]}
                </button>
              ))}
        </div>
        <CustomizeButton device={mode} seat={state.team ? seat : undefined} compact />
      </div>
      <div className="binds">
        {c.moves.map((label, i) => (
          <div className="binding" key={label}>
            <div className="key-group">
              {binds[i].map((key) => (
                <kbd key={key} className={mode === 'gamepad' && i ? 'pad-key' : ''}>
                  {mode === 'gamepad' ? <PadButton value={key} /> : key}
                </kbd>
              ))}
            </div>
            <div className="binding-label">
              <b>{label}</b>
              <small>{tips[i]}</small>
            </div>
          </div>
        ))}
      </div>
      {mode === 'gamepad' && (
        <div className="stick-note controller-note">
          {pad.name && <strong>{pad.name}</strong>}
          <span>
            <PadButton value={pad.confirm} /> {c.confirm}
          </span>
          <span>
            <PadButton value={pad.back} /> {c.back}
          </span>
          <span>
            <b>
              <PadButton value={pad.pause} />
            </b>{' '}
            {t.pause}
          </span>
        </div>
      )}
      {mode === 'gamepad' && !padLayout && <p className="stick-note">{c.note}</p>}
      {mode === 'keyboard' && (
        <div className="stick-note controller-note">
          <span>
            <b>{keyLabel(keys.jumpAlt)}</b> {c.moves[2]}
          </span>
          <span>
            <b>Esc / {keyLabel(keys.pause)}</b> {t.pause}
          </span>
        </div>
      )}
    </section>
  )
}
