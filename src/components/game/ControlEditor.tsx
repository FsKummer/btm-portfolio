import { useCallback, useLayoutEffect, useState } from 'react'
import { cabinet, type Device } from '../../game/store/cabinet'
import { actions, defaults, directions, keyLabel, rebind } from '../../game/systems/bindings'
import type { Action, Bindings, KeySlot } from '../../game/systems/bindings'
import { profileFor, seats, type Seat } from '../../game/systems/team'
import { controls } from '../../game/systems/input'
import { Icon } from './Icon'
import { PadButton } from './PadButton'
import { useLanguage } from './useLanguage'
import './ControlEditor.css'

type State = ReturnType<typeof cabinet.read>

export function CustomizeButton({
  device,
  compact,
  seat,
}: {
  device: Device
  compact?: boolean
  seat?: Seat
}) {
  const { t } = useLanguage()
  return (
    <button
      type="button"
      className="configure"
      data-nav
      aria-haspopup="dialog"
      aria-label={seat === undefined ? t.controls.customize : seat + 1 + 'P · ' + t.controls.customize}
      onClick={() => cabinet.customize(device, seat)}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        stroke="currentColor"
        fill="none"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path d="M1 5h3m4 0h7M1 11h7m4 0h3M4 3h4v4H4zm4 6h4v4H8z" />
      </svg>
      {compact ? t.controls.edit : t.controls.customize}
    </button>
  )
}

export function ControlEditor({ state }: { state: State }) {
  const { t } = useLanguage()
  const c = t.controls
  const { editorSeat, team } = state
  const { bindings, padLayout: pad, device: assigned } = profileFor(state, editorSeat)
  const [device, setDevice] = useState(team && assigned !== 'touch' ? assigned : state.editorDevice)
  const [slot, setSlot] = useState<KeySlot>()
  const [status, setStatus] = useState('')
  const [undo, setUndo] = useState<Bindings>()
  const keyboard = device === 'keyboard'
  const profile = keyboard ? 'keyboard' : pad?.profile
  const labels = {
    strike: c.moves[1],
    jump: c.moves[2],
    special: c.moves[3],
    throw: c.moves[4],
    pause: t.pause,
    up: c.up,
    down: c.down,
    left: c.left,
    right: c.right,
  }

  const save = useCallback(
    (next: Bindings, swapped = false, restore = false) => {
      const persisted = cabinet.setBindings(next, editorSeat)
      setStatus((swapped ? c.swapped + ' ' : '') + (persisted ? c.saved : c.session))
      setUndo(restore ? undefined : bindings)
      setSlot(undefined)
    },
    [bindings, c, editorSeat],
  )

  useLayoutEffect(() => {
    if (!slot || !profile) return
    const stop = controls.listen({
      device,
      accept(value) {
        if (value === null) {
          setStatus('')
          setSlot(undefined)
        } else if (profile === 'keyboard' && typeof value === 'string') {
          if (!keyLabel(value)) {
            setStatus(c.reserved)
            return
          }
          const { next, swapped } = rebind(bindings.keyboard, slot, value)
          save({ ...bindings, keyboard: next }, swapped)
        } else if (profile !== 'keyboard' && typeof value === 'number') {
          const { next, swapped } = rebind(bindings[profile], slot as Action, value)
          save({ ...bindings, [profile]: next }, swapped)
        }
      },
    })
    const timer = window.setTimeout(() => {
      setStatus('')
      setSlot(undefined)
    }, 8000)
    return () => {
      stop()
      window.clearTimeout(timer)
    }
  }, [slot, device, profile, bindings, c, save])

  function binding(action: Action, alternate = false) {
    const id = (alternate ? action + 'Alt' : action) as KeySlot
    const label = labels[action]
    const current = keyboard ? keyLabel(bindings.keyboard[id]) : pad?.[action]
    const listening = id === slot
    return (
      <button
        type="button"
        data-nav
        data-binding={id}
        data-default={id === 'strike' ? '' : undefined}
        className={alternate ? 'alternate' : 'main-binding'}
        aria-pressed={listening}
        onClick={() => {
          setSlot(listening ? undefined : id)
          setStatus('')
        }}
      >
        <span className={alternate ? 'sr-only' : ''}>
          {label}
          {alternate && ' · ' + c.alternate}
        </span>
        <kbd>{listening ? '…' : !keyboard && current ? <PadButton value={current} /> : current}</kbd>
      </button>
    )
  }

  function row(action: Action) {
    return (
      <div className="editor-row" key={action}>
        {binding(action)}
        {keyboard && (action === 'jump' || directions.some((d) => d === action)) && binding(action, true)}
      </div>
    )
  }

  return (
    <>
      <div className="editor-devices" role="group" aria-label={c.scheme}>
        {team
          ? seats.map((seat) => {
              const player = profileFor(state, seat)
              return (
                <button
                  key={seat}
                  data-seat={seat}
                  data-nav
                  aria-pressed={seat === editorSeat}
                  data-default={!profile && seat === editorSeat ? '' : undefined}
                  onClick={() => cabinet.editSeat(seat)}
                >
                  {seat + 1}P <Icon name={player.device} /> {player.padLayout?.name || c[player.device]}
                </button>
              )
            })
          : (['keyboard', 'gamepad'] as const).map((mode) => (
              <button
                key={mode}
                data-nav
                data-default={!profile && mode === 'gamepad' ? '' : undefined}
                aria-pressed={mode === device}
                onClick={() => {
                  setDevice(mode)
                  setSlot(undefined)
                  setStatus('')
                  setUndo(undefined)
                }}
              >
                <Icon name={mode} />
                {c[mode]}
                {mode === 'gamepad' && pad?.name && <small>{pad.name}</small>}
              </button>
            ))}
      </div>
      {!profile ? (
        <div className="connect-pad" role="status">
          <Icon name="gamepad" />
          {c.connect}
        </div>
      ) : (
        <>
          <p className="edit-instruction" aria-live="polite">
            {team && editorSeat + 1 + 'P · '}
            {slot ? (keyboard ? c.key : c.button) + ' · ' + c.cancel : c.assign}
          </p>
          <div className="editor-grid">
            <div>{actions.map(row)}</div>
            <div>
              {directions.map(row)}
              <div className="fixed-inputs">
                {keyboard
                  ? c.menuKeys
                  : pad && (
                      <>
                        {c.menuPad} <PadButton value={pad.confirm} /> {c.confirm} ·{' '}
                        <PadButton value={pad.back} /> {c.back}
                      </>
                    )}
              </div>
            </div>
          </div>
          <div className="edit-status" role="status">
            <span>{status || c.autoSave}</span>
            {undo && (
              <button data-nav onClick={() => save(undo, false, true)}>
                {c.undo}
              </button>
            )}
          </div>
        </>
      )}
      <div className="edit-actions">
        {profile && (
          <button
            className="reset-bindings"
            data-nav
            onClick={() => save({ ...bindings, [profile]: defaults[profile] })}
          >
            <span aria-hidden="true">↺</span> {c.reset}
          </button>
        )}
        <button data-nav className="arcade-button primary" onClick={() => cabinet.closeDialog()}>
          {c.done} <Icon name="arrow" />
        </button>
      </div>
    </>
  )
}
