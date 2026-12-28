import type { CSSProperties } from 'react'
import { cabinet } from '../../game/store/cabinet'
import { districts, fighters } from '../../game/data/cabinet'
import { difficulties, enemyCount, rules } from '../../game/data/difficulty'
import { useLanguage } from './useLanguage'
import { LanguageOptions } from './LanguageMenu'
import { SPECIAL_RECHARGE } from '../../game/core/combat'
import { keyLabel } from '../../game/systems/bindings'
import { ControlEditor, CustomizeButton } from './ControlEditor'
import { GameCanvas } from './GameCanvas'
import { ControlDeck } from './ControlDeck'
import { PadButton } from './PadButton'
import { Lobby, OnlineRoster, Signal } from './OnlineCoop'
import { RankingDialog, ScoreButton } from './Ranking'
import { TeamSetup, TeamRoster } from './LocalCoop'
import { profileFor, type Seat } from '../../game/systems/team'
import { Icon } from './Icon'

type State = ReturnType<typeof cabinet.read>
const timeText = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')

export function Marquee({ unlocked }: { unlocked: boolean }) {
  const { t } = useLanguage()
  return (
    <section className="stage-view marquee" aria-label={t.titleScreen}>
      <link rel="prefetch" as="image" href="/assets/story/room.webp" />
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
          {t.pitch}
          <br />
          {t.mission}
        </p>
        <div className="menu-actions">
          <button data-nav data-default className="arcade-button primary" onClick={() => cabinet.intro()}>
            <Icon name="play" />
            {t.start}
          </button>
          <button data-nav className="arcade-button coop-start" onClick={() => cabinet.setup()}>
            <Icon name="gamepad" /> {t.coop.title}
          </button>
          <button data-nav className="arcade-button online-start" onClick={() => cabinet.connect()}>
            <Signal /> {t.online.title}
          </button>
        </div>
        <div className="title-links">
          <button data-nav className="text-button" onClick={() => cabinet.dialog('guide')}>
            <Icon name="help" />
            {t.guide}
          </button>
          <button data-nav className="rank-launch" onClick={() => cabinet.dialog('ranking')}>
            <Icon name="trophy" />
            {t.rank.menu}
          </button>
          {unlocked && (
            <button className="vault-shortcut" data-nav onClick={() => cabinet.vault()}>
              <Icon name="file" /> {t.openVault} <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
      </div>
      <div className="boss-caption">
        <Icon name="skull" />
        {t.capt}
      </div>
    </section>
  )
}

export function Roster({ state }: { state: State }) {
  const { t } = useLanguage()
  const selected = fighters[state.selected]
  const { online } = state
  const coop = state.team || online
  const seat = coop ? state.selecting : 0
  const picked = (i: number) => i === state.selected || (coop && i === state.partner)

  return (
    <section className="stage-view roster">
      <div className="roster-inner">
        <div className="small-line">
          <span className="speed-marks" />
          {t.select}
          {state.device !== 'touch' && (
            <span className="roster-keys">
              ◀ ▶ {t.fighter} &nbsp; {online?.seat === 1 ? t.online.hostPicks : '▲ ▼ ' + t.difficulty}
            </span>
          )}
        </div>
        <h1>{(coop ? t.coop.choose : t.choose).toUpperCase()}</h1>
        <div className="fighters" role="group" aria-label={t.choose}>
          {fighters.map((f, i) => (
            <button
              key={f.id}
              data-nav
              data-fighter={i}
              aria-pressed={!!picked(i)}
              className={'fighter' + (picked(i) ? ' selected' : '')}
              style={{ '--accent': f.color } as CSSProperties}
              onClick={() => cabinet.pick(i, seat)}
            >
              {coop && picked(i) ? (
                <span className="team-tags">
                  {i === state.selected && <b data-seat="0">1P</b>}
                  {i === state.partner && <b data-seat="1">2P</b>}
                </span>
              ) : (
                <span className="fighter-id">{i === state.selected ? '▶ 1P' : '0' + (i + 1)}</span>
              )}
              <span className="portrait">
                <img src={'/assets/art/' + f.id + '.webp'} alt="" />
              </span>
              <span className="fighter-name">{f.name}</span>
              <span className="fighter-style">{t.fighters[f.id].style}</span>
            </button>
          ))}
        </div>
        <div className="difficulty">
          <div className="difficulty-label">
            <span id="difficulty-label">{t.difficulty}</span>
            <span aria-live="polite">
              <span className="sr-only">{t.levels[state.difficulty]} · </span>
              {enemyCount(state.difficulty, coop ? 'coop' : 'solo')} {t.foes}
              {coop && (
                <span className="boss-bonus">
                  {' · '}
                  {t.coop.bossHp} +{rules[state.difficulty].coop.bossHpBonus}%
                </span>
              )}
              <span className="difficulty-hint"> · {t.hints[state.difficulty]}</span>
            </span>
          </div>
          <div role="group" aria-labelledby="difficulty-label" className="difficulty-options">
            {difficulties.map((level, i) => (
              <button
                key={level}
                disabled={online?.seat === 1}
                aria-pressed={level === state.difficulty}
                onClick={() => cabinet.setDifficulty(level)}
              >
                <span aria-hidden="true" className="threat-bars">
                  {difficulties.slice(0, i + 1).map((bar) => (
                    <i key={bar} />
                  ))}
                </span>
                {t.levels[level]}
              </button>
            ))}
          </div>
        </div>
        <div className="roster-actions">
          {online ? (
            <OnlineRoster state={state} />
          ) : state.team ? (
            <TeamRoster state={state} />
          ) : (
            <div className="fighter-stats" aria-live="polite">
              <span>
                {selected.fullName}
                <b>{t.fighters[selected.id].special}</b>
              </span>
              <span className="stat">
                {t.power} <i style={{ '--fill': selected.power * 20 + '%' } as CSSProperties} />
              </span>
              <span className="stat">
                {t.speed} <i style={{ '--fill': selected.speed * 20 + '%' } as CSSProperties} />
              </span>
            </div>
          )}
          {online ? (
            <button
              data-nav
              data-default
              className={'arcade-button ' + (online.ready ? 'secondary' : 'primary')}
              onClick={() => cabinet.toggleReady()}
            >
              <Icon name={online.ready ? 'close' : 'play'} />
              {online.ready ? t.online.cancel : t.online.lock}
            </button>
          ) : (
            <button data-nav data-default className="arcade-button primary" onClick={() => cabinet.play()}>
              <Icon name="play" />
              {state.team?.includes(null) ? t.coop.devices : t.fight}
            </button>
          )}
        </div>
      </div>
      <button data-nav className="back-link" onClick={() => cabinet.title()}>
        ← {t.title}
      </button>
    </section>
  )
}

function FighterHud({ state, seat }: { state: State; seat: Seat }) {
  const { t } = useLanguage()
  const h = seat ? state.partnerHud : state.hud
  if (!h) return null
  const f = fighters[seat ? state.partner : state.selected]
  const local = !state.online || state.online.seat === seat
  const coop = state.team || state.online
  const { device, padLayout, bindings } = profileFor(state, state.online ? 0 : seat)
  const pad = device === 'gamepad' ? padLayout : null
  return (
    <div className="player-status" data-seat={seat}>
      <div className="fighter-hud">
        <div className="health-name">
          <b>{seat + 1}P</b>
          {f.name}
          {h.weapon && (
            <span
              className="weapon-count"
              role="status"
              aria-label={t.items[h.weapon.kind] + ', ' + t.remaining(h.weapon.uses)}
            >
              {t.items[h.weapon.kind]} ×{h.weapon.uses}
            </span>
          )}
        </div>
        <span
          className="health-bar"
          role="meter"
          aria-label={coop ? seat + 1 + 'P · ' + f.name + ' · ' + t.health : t.health}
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
          {h.special === 0 ? t.ready : Math.ceil(h.special) + 's'}
        </span>
        {!h.hp && coop && <span className="ko-label">{t.coop.down}</span>}
        {local && h.weapon && device !== 'touch' && !(coop && h.pickup) && (
          <span className="throw-hint">
            <b>{pad ? <PadButton value={pad.throw} /> : keyLabel(bindings.keyboard.throw)}</b> {t.throw}
          </span>
        )}
      </div>
      {local && h.pickup && (
        <div className="pickup-hint">
          {coop && <strong>{seat + 1}P </strong>}
          <b>
            {pad ? (
              <PadButton value={pad.strike} />
            ) : device === 'touch' ? (
              t.controls.buttons[1]
            ) : (
              keyLabel(bindings.keyboard.strike)
            )}
          </b>{' '}
          {t.pickup} {t.items[h.pickup].toLowerCase()}
        </div>
      )}
      {h.combo > 1 && (
        <div className="combo">
          {h.combo}
          <small>{t.combo.toUpperCase()}</small>
        </div>
      )}
    </div>
  )
}

export function Arena({ state }: { state: State }) {
  const { t } = useLanguage()
  const h = state.hud
  return (
    <section className="field stage-view" aria-label={t.arena}>
      {h.boss && h.stage === districts.length - 1 && (
        <link rel="prefetch" as="image" href="/assets/story/rescue.webp" />
      )}
      <GameCanvas />
      {state.ready && (!state.online || state.online.peerLoaded) ? (
        <>
          <FighterHud state={state} seat={0} />
          {(state.team || state.online) && <FighterHud state={state} seat={1} />}
          <div className="time-hud">
            <Icon name="clock" />
            {timeText(h.seconds)}
          </div>
          <button className="pause-control" aria-label={t.pause} onClick={() => cabinet.dialog('pause')}>
            <Icon name="pause" />
          </button>
          {h.notice && (
            <div className="district-intro">
              <span>
                {t.district.toUpperCase()} 0{h.stage + 1}
              </span>
              <b>{t.districts[h.stage]}</b>
            </div>
          )}
          {!h.notice && !h.gate && !h.crossing && (
            <div className="go">
              {h.wave === districts[h.stage].waves.length ? t.exits[h.stage] : t.go} <Icon name="arrow" />
            </div>
          )}
          {h.bossMax > 0 && (
            <div className="boss-meter">
              {h.braced && <strong>{t.braced}</strong>}
              <span>
                <Icon name="skull" />
                {h.boss && t[h.boss]}
              </span>
              <i
                role="meter"
                aria-label={h.boss && t[h.boss] + ' · ' + t.health}
                aria-valuemin={0}
                aria-valuemax={h.bossMax}
                aria-valuenow={h.bossHp}
              >
                <b style={{ width: (h.bossHp / h.bossMax) * 100 + '%' }} />
              </i>
            </div>
          )}
        </>
      ) : (
        <div className="loading">
          <Icon name="cabinet" />
          <b>{state.loadError ? t.failed : state.ready ? t.online.loading : t.loading}</b>
          {state.loadError && (
            <button data-nav data-default className="arcade-button secondary" onClick={() => cabinet.title()}>
              {t.back}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function Result({ state }: { state: State }) {
  const { t } = useLanguage()
  return (
    <section className="stage-view result lost">
      <div className="result-panel">
        <span className="result-icon">
          <Icon name="skull" />
        </span>
        <div className="small-line">
          {state.hud.seconds === 0 ? t.timeUp : state.team || state.online ? t.coop.teamDown : t.down}
        </div>
        <h1>{t.continueTitle}</h1>
        <p>
          {t.district} 0{state.hud.stage + 1} · {t.districts[state.hud.stage]} ·{' '}
          <b className="mode">{t.levels[state.difficulty]}</b>
          <br />
          {state.hud.seconds === 0 ? t.fresh : t.retry}
        </p>
        <div className="menu-actions">
          {state.online?.seat === 1 ? (
            <p role="status">{t.online.retry}</p>
          ) : (
            <button data-nav data-default className="arcade-button primary" onClick={() => cabinet.retry()}>
              <Icon name="play" />
              {state.hud.seconds === 0 ? t.restart : t.continue}
            </button>
          )}
          <button data-nav className="arcade-button secondary" onClick={() => cabinet.title()}>
            {t.title}
          </button>
        </div>
        <ScoreButton state={state} />
      </div>
    </section>
  )
}

type OverlayProps = { state: State; full: boolean; toggleFull: () => void }
export function Overlay({ state, full, toggleFull }: OverlayProps) {
  const { t } = useLanguage()
  if (state.dialog === 'ranking' || state.dialog === 'submit') return <RankingDialog state={state} />
  const lobby = state.dialog === 'online' && state.lobby
  const waiting = state.online?.peerPaused && !state.online.paused
  const help = state.dialog === 'guide'
  const editing = state.dialog === 'controls'
  const pairing = state.dialog === 'team'
  const choosingLanguage = state.dialog === 'language'
  return (
    <div className="modal-backdrop">
      <section
        aria-modal="true"
        role="dialog"
        aria-labelledby="dialog-heading"
        className={
          'dialog ' +
          (lobby
            ? 'online-lobby'
            : help
              ? 'manual'
              : pairing
                ? 'team-setup'
                : editing
                  ? 'control-editor'
                  : '')
        }
      >
        <button data-nav className="close" aria-label={t.close} onClick={() => cabinet.closeDialog()}>
          <Icon name="close" />
        </button>
        <div className="small-line">
          <span className="speed-marks" />
          Bitrot Brawl
        </div>
        <h2 id="dialog-heading" tabIndex={-1}>
          {lobby
            ? t.online.title.toUpperCase()
            : pairing
              ? t.coop.title.toUpperCase()
              : editing
                ? t.controls.customize.toUpperCase()
                : choosingLanguage
                  ? t.chooseLanguage.toUpperCase()
                  : help
                    ? t.guide.toUpperCase()
                    : t.paused}
        </h2>
        {lobby ? (
          <Lobby lobby={lobby} />
        ) : pairing ? (
          <TeamSetup state={state} />
        ) : editing ? (
          <ControlEditor key={state.editorSeat} state={state} />
        ) : choosingLanguage ? (
          <LanguageOptions />
        ) : help ? (
          <>
            <p>{t.guideGoal}</p>
            <ControlDeck key={state.device} state={state} compact />
            <p>{t.guideCombat}</p>
            <button
              data-nav
              data-default
              className="arcade-button primary"
              onClick={() => cabinet.dialog(null)}
            >
              {t.gotIt} <Icon name="arrow" />
            </button>
          </>
        ) : (
          <>
            <p>
              {t.district} 0{state.hud.stage + 1} · {t.districts[state.hud.stage]} ·{' '}
              <b className="mode">{t.levels[state.difficulty]}</b>
            </p>
            {(state.online?.stalled || waiting) && (
              <p role="status" className="wait-partner">
                {state.online?.stalled ? t.online.stalled : t.online.paused}
              </p>
            )}
            {state.team?.includes(null) && (
              <p role="alert" className="missing">
                {t.coop.missing}
              </p>
            )}
            <div className="menu-actions">
              <button
                data-nav
                data-default
                className="arcade-button primary"
                disabled={state.online?.stalled || waiting}
                onClick={() => (state.team?.includes(null) ? cabinet.setup() : cabinet.dialog(null))}
              >
                <Icon name="play" />
                {state.team?.includes(null) ? t.coop.devices : t.resume}
              </button>
              <button data-nav className="arcade-button secondary" onClick={() => cabinet.title()}>
                {t.quit}
              </button>
            </div>
            <div className="pause-settings">
              <CustomizeButton device={state.device} />
              {state.team && !state.team.includes(null) && (
                <button data-nav className="configure" onClick={() => cabinet.setup()}>
                  <Icon name="gamepad" /> {t.coop.devices}
                </button>
              )}
              <button data-nav className="configure" onClick={toggleFull}>
                <Icon name="expand" /> {full ? t.exitFull : t.fullscreen}
              </button>
            </div>
            <LanguageOptions compact />
          </>
        )}
      </section>
    </div>
  )
}
