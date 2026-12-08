import type { CSSProperties } from 'react'
import { cabinet } from '../../game/store/cabinet'
import { districts, fighters, portfolio } from '../../game/data/cabinet'
import { SPECIAL_RECHARGE } from '../../game/core/combat'
import { GameCanvas } from './GameCanvas'
import { ControlDeck } from './ControlDeck'
import { Icon } from './Icon'

type State = ReturnType<typeof cabinet.read>
const timeText = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')

export function Marquee({ unlocked }: { unlocked: boolean }) {
  return (
    <section className="stage-view marquee" aria-label="Bitrot Brawl title screen">
      <div className="marquee-art" />
      <div className="marquee-content">
        <div className="location">
          <span className="speed-marks" aria-hidden="true" />
          Neon Harbor, 199X
        </div>
        <h1>
          <img
            fetchPriority="high"
            src="/assets/art/bitrot-brawl.webp"
            alt="Bitrot Brawl"
            width="960"
            height="372"
          />
        </h1>
        <p>
          A pirate bug hijacked the city’s mainframe.
          <br />
          Pick a fighter. Take back the streets.
        </p>
        <div className="menu-actions">
          <button data-nav data-default className="arcade-button primary" onClick={() => cabinet.select()}>
            <Icon name="play" />
            Start game
          </button>
          <button data-nav className="arcade-button secondary" onClick={() => cabinet.dialog('guide')}>
            <Icon name="help" />
            How to play
          </button>
        </div>
        {unlocked && (
          <button className="vault-shortcut" data-nav onClick={() => cabinet.vault()}>
            <Icon name="file" /> Open portfolio vault →
          </button>
        )}
      </div>
      <div className="boss-caption">
        <Icon name="skull" />
        Capt. Crashtooth
      </div>
    </section>
  )
}

export function Roster({ state }: { state: State }) {
  const selected = fighters[state.selected]
  return (
    <section className="stage-view roster">
      <div className="roster-inner">
        <div className="small-line">
          <span className="speed-marks" />
          Player select
        </div>
        <h1>CHOOSE YOUR FIGHTER</h1>
        <div className="fighters" role="group" aria-label="Choose your fighter">
          {fighters.map((f, i) => (
            <button
              key={f.id}
              data-nav
              data-fighter={i}
              aria-pressed={i === state.selected}
              className={'fighter' + (i === state.selected ? ' selected' : '')}
              style={{ '--accent': f.color } as CSSProperties}
              onClick={() => cabinet.pick(i)}
            >
              <span className="fighter-id">{i === state.selected ? '▶ 1P' : '0' + (i + 1)}</span>
              <span className="portrait">
                <img src={'/assets/art/' + f.id + '.webp'} alt="" />
              </span>
              <span className="fighter-name">{f.name}</span>
              <span className="fighter-style">{f.style}</span>
            </button>
          ))}
        </div>
        <div className="roster-actions">
          <div className="fighter-stats" aria-live="polite">
            <span>
              {selected.fullName}
              <b>{selected.special}</b>
            </span>
            <span className="stat">
              PWR <i style={{ '--fill': selected.power * 20 + '%' } as CSSProperties} />
            </span>
            <span className="stat">
              SPD <i style={{ '--fill': selected.speed * 20 + '%' } as CSSProperties} />
            </span>
          </div>
          <button data-nav data-default className="arcade-button primary" onClick={() => cabinet.play()}>
            <Icon name="play" />
            Hit the streets
          </button>
        </div>
      </div>
      <button data-nav className="back-link" onClick={() => cabinet.title()}>
        ← Title screen
      </button>
    </section>
  )
}

export function Arena({ state }: { state: State }) {
  const h = state.hud,
    f = fighters[state.selected]
  return (
    <section className="field stage-view" aria-label="Fight">
      <GameCanvas />
      {state.ready ? (
        <>
          <div className="fighter-hud">
            <div className="health-name">
              <b>1P</b>
              {f.name}
            </div>
            <span
              className="health-bar"
              role="meter"
              aria-label="Health"
              aria-valuemin={0}
              aria-valuemax={h.maxHp}
              aria-valuenow={h.hp}
            >
              <i style={{ width: (h.hp / h.maxHp) * 100 + '%' }} />
            </span>
            <span className="sp-meter">
              <Icon name="bolt" />
              <i>
                <b style={{ width: (1 - h.special / SPECIAL_RECHARGE) * 100 + '%' }} />
              </i>
              {h.special === 0 ? 'READY' : Math.ceil(h.special) + 's'}
            </span>
          </div>
          <div className="time-hud">
            <Icon name="clock" />
            {timeText(h.seconds)}
          </div>
          <button className="pause-control" aria-label="Pause game" onClick={() => cabinet.dialog('pause')}>
            <Icon name="pause" />
          </button>
          {h.notice && (
            <div className="district-intro">
              <span>DISTRICT 0{h.stage + 1}</span>
              <b>{districts[h.stage].name}</b>
            </div>
          )}
          {!h.notice && !h.gate && !h.crossing && (
            <div className="go">
              {h.wave === districts[h.stage].waves.length ? districts[h.stage].exit : 'GO'} <Icon name="arrow" />
            </div>
          )}
          {h.combo > 1 && (
            <div className="combo">
              {h.combo}
              <small>HIT COMBO</small>
            </div>
          )}
          {h.bossMax > 0 && (
            <div className="boss-meter">
              <span>
                <Icon name="skull" />
                {h.bossName}
              </span>
              <i>
                <b style={{ width: (h.bossHp / h.bossMax) * 100 + '%' }} />
              </i>
            </div>
          )}
        </>
      ) : (
        <div className="loading">
          <Icon name="cabinet" />
          <b>{state.loadError || 'Loading district…'}</b>
          {state.loadError && (
            <button data-nav data-default className="arcade-button secondary" onClick={() => cabinet.title()}>
              Return to title
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function Result({ state }: { state: State }) {
  const won = state.screen === 'vault'
  return (
    <section className={'stage-view result ' + (won ? 'won' : 'lost')}>
      <div className="result-panel">
        <span className="result-icon">
          <Icon name={won ? 'trophy' : 'skull'} />
        </span>
        <div className="small-line">{won ? 'MAINFRAME RESTORED' : state.reason}</div>
        <h1>{won ? 'CITY SAVED!' : 'CONTINUE?'}</h1>
        {won ? (
          <>
            <p>Crashtooth is history. The portfolio vault is yours.</p>
            <div className="contact-card">
              <strong>{portfolio.name}</strong>
              <small>{portfolio.role}</small>
              <a data-nav data-default className="arcade-button primary" href={portfolio.cv} download>
                <Icon name="file" />
                Download résumé
              </a>
              <a data-nav className="email" href={'mailto:' + portfolio.email}>
                {portfolio.email}
              </a>
              <div className="socials">
                <a data-nav href={portfolio.linkedin} target="_blank" rel="noreferrer">
                  LinkedIn ↗
                </a>
                <a data-nav href={portfolio.github} target="_blank" rel="noreferrer">
                  GitHub ↗
                </a>
              </div>
            </div>
            <button data-nav className="text-button" onClick={() => cabinet.title()}>
              ← Title screen
            </button>
          </>
        ) : (
          <>
            <p>
              District 0{state.hud.stage + 1} · {districts[state.hud.stage].name}
              <br />
              {state.hud.seconds === 0
                ? 'Start a fresh seven-minute run.'
                : 'Retry from the start of this district with full health.'}
            </p>
            <div className="menu-actions">
              <button data-nav data-default className="arcade-button primary" onClick={() => cabinet.retry()}>
                <Icon name="play" />
                {state.hud.seconds === 0 ? 'Restart run' : 'Continue'}
              </button>
              <button data-nav className="arcade-button secondary" onClick={() => cabinet.title()}>
                Title screen
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

export function Overlay({ state }: { state: State }) {
  const help = state.dialog === 'guide'
  return (
    <div className="modal-backdrop">
      <section
        aria-modal="true"
        role="dialog"
        aria-labelledby="dialog-heading"
        className={'dialog ' + (help ? 'manual' : '')}
      >
        <button data-nav className="close" aria-label="Close dialog" onClick={() => cabinet.dialog(null)}>
          <Icon name="close" />
        </button>
        <div className="small-line">
          <span className="speed-marks" />
          Bitrot Brawl
        </div>
        <h2 id="dialog-heading" tabIndex={-1}>
          {help ? 'HOW TO PLAY' : 'PAUSED'}
        </h2>
        {help ? (
          <>
            <p>
              You have seven minutes to cross four districts. Get past Foreman Marcos at the docks and beat Captain
              Crashtooth to unlock Felipe’s résumé and contact info.
            </p>
            <ControlDeck device={state.device} compact />
            <p>
              Hold Strike for a combo. Press Strike during a jump to kick enemies off their feet. Change lanes to
              dodge a charge, and jump when a boss marks the pavement with a ring.
            </p>
            <button data-nav data-default className="arcade-button primary" onClick={() => cabinet.dialog(null)}>
              Got it <Icon name="arrow" />
            </button>
          </>
        ) : (
          <>
            <p>
              District 0{state.hud.stage + 1} · {districts[state.hud.stage].name}
            </p>
            <div className="menu-actions">
              <button data-nav data-default className="arcade-button primary" onClick={() => cabinet.dialog(null)}>
                <Icon name="play" />
                Resume
              </button>
              <button data-nav className="arcade-button secondary" onClick={() => cabinet.title()}>
                End run
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
