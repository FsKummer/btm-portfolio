import { useState } from 'react'
import type { Device } from '../../game/store/cabinet'
import { Icon } from './Icon'

const modes: Device[] = ['keyboard', 'gamepad', 'touch']
const binds = {
  keyboard: [['W', 'A', 'S', 'D'], ['J'], ['K'], ['L']],
  gamepad: [['D-PAD'], ['X'], ['A'], ['B']],
  touch: [['PAD'], ['HIT'], ['JUMP'], ['SP']],
}
const moves = ['Move', 'Strike', 'Jump', 'Special']
const tips = {
  keyboard: ['or arrow keys', 'hold for combo', 'then J to kick', 'area attack'],
  gamepad: ['or left stick', 'hold for combo', 'then Strike to kick', 'area attack'],
  touch: ['slide to move', 'hold for combo', 'then HIT to kick', 'area attack'],
}
export function ControlDeck({ device, compact = false }: { device: Device; compact?: boolean }) {
  const [chosen, setChosen] = useState<Device>()
  const mode = chosen ?? device
  return (
    <section className={'control-deck' + (compact ? ' compact' : '')} aria-label="Control reference">
      <div className="deck-head">
        <h2>
          <Icon name="stick" />
          Control deck
        </h2>
        <div className="device-tabs" aria-label="Control scheme">
          {modes.map((m) => (
            <button
              type="button"
              data-nav={compact || undefined}
              key={m}
              aria-pressed={mode === m}
              onClick={() => setChosen(m)}
            >
              <Icon name={m} />
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="binds">
        {moves.map((label, i) => (
          <div className="binding" key={label}>
            <div className="key-group">
              {binds[mode][i].map((key) => (
                <kbd key={key} className={mode === 'gamepad' && i ? 'pad-key' : ''}>
                  {key}
                </kbd>
              ))}
            </div>
            <div className="binding-label">
              <b>{label}</b>
              <small>{tips[mode][i]}</small>
            </div>
          </div>
        ))}
      </div>
      {mode === 'gamepad' && (
        <p className="stick-note">USB arcade sticks use buttons 1, 2, and 3 for Strike, Jump, and Special.</p>
      )}
    </section>
  )
}
