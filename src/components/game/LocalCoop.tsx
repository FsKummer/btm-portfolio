import { cabinet } from '../../game/store/cabinet'
import { fighters } from '../../game/data/cabinet'
import { identifyPad } from '../../game/systems/gamepad'
import { profileFor, seats } from '../../game/systems/team'
import { useLanguage } from './useLanguage'
import { CustomizeButton } from './ControlEditor'
import { Icon } from './Icon'
import './LocalCoop.css'

type State = ReturnType<typeof cabinet.read>

export function TeamSetup({ state }: { state: State }) {
  const { t } = useLanguage()
  const { team, controllers, screen } = state
  if (!team) return null
  const starting = screen === 'title'
  const ready = !team.includes(null)
  const devices = [
    { port: 'keyboard' as const, label: t.controls.keyboard },
    ...controllers.map((p) => ({
      port: p.index,
      label: (identifyPad(p).name || t.controls.gamepad) + ' · ' + (p.index + 1),
    })),
  ]
  return (
    <>
      <p>{t.coop.assign}</p>
      <div className="team-ports">
        {seats.map((seat) => (
          <section className="port-card" key={seat} data-seat={seat} aria-label={seat + 1 + 'P'}>
            <h3>
              {seat + 1}P <i />
            </h3>
            {devices.map(({ port, label }) => (
              <button
                key={port}
                type="button"
                className="port-option"
                data-nav
                data-port={port}
                data-default={!ready && seat === 0 && team[seat] === port ? '' : undefined}
                aria-pressed={team[seat] === port}
                onClick={() => cabinet.setPort(seat, port)}
              >
                <Icon name={port === 'keyboard' ? 'keyboard' : 'gamepad'} />
                {label}
                {team[seat] === port && <i aria-hidden="true">✓</i>}
              </button>
            ))}
            {team[seat] !== null && (
              <CustomizeButton compact device={profileFor(state, seat).device} seat={seat} />
            )}
          </section>
        ))}
      </div>
      <p className={'port-help' + (ready ? '' : ' missing')} role="status">
        {ready ? t.coop.rules : starting ? t.coop.wait : t.coop.missing}
      </p>
      <button
        data-nav
        data-default={ready ? '' : undefined}
        disabled={!ready}
        className="arcade-button primary"
        onClick={() => (starting ? cabinet.intro() : cabinet.closeDialog())}
      >
        <Icon name="play" /> {starting ? t.coop.start : t.controls.done}
      </button>
    </>
  )
}

export function TeamRoster({ state }: { state: State }) {
  const { t } = useLanguage()
  return (
    <div className="team-roster">
      {seats.map((seat) => {
        const { device, padLayout } = profileFor(state, seat)
        const current = seat === 0 ? state.selected : state.partner
        const fighter = fighters[current]
        const port = state.team?.[seat]
        return (
          <div key={seat} className="seat-pick" data-seat={seat}>
            <button
              aria-label={seat + 1 + 'P · ' + t.coop.previous}
              onClick={() => cabinet.pick(current - 1, seat)}
            >
              ‹
            </button>
            <button
              className="pick-name"
              aria-pressed={state.selecting === seat}
              onClick={() => cabinet.selectSeat(seat)}
            >
              <strong>{seat + 1}P</strong>
              <span>
                {fighter.name}
                <small>
                  <Icon name={device} /> {padLayout?.name || t.controls[device]}
                  {typeof port === 'number' && ' · ' + (port + 1)}
                </small>
              </span>
            </button>
            <button
              aria-label={seat + 1 + 'P · ' + t.coop.next}
              onClick={() => cabinet.pick(current + 1, seat)}
            >
              ›
            </button>
          </div>
        )
      })}
    </div>
  )
}
