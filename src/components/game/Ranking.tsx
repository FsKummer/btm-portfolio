import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { fighters, type FighterId } from '../../game/data/cabinet'
import { difficulties, type Difficulty } from '../../game/data/difficulty'
import { validName, type Board, type Entry, type Mode } from '../../game/ranking/board'
import { loadBoard, nickname } from '../../game/ranking/client'
import { cabinet } from '../../game/store/cabinet'
import { Icon } from './Icon'
import { useLanguage } from './useLanguage'
import './Ranking.css'

type State = ReturnType<typeof cabinet.read>
const pageSize = 10
const points = (score: number) => String(score).padStart(6, '0')
function clock(ms: number | null) {
  if (ms === null) return '—'
  const seconds = Math.round(ms / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function ScoreButton({ state }: { state: State }) {
  const {
    t: { rank },
  } = useLanguage()
  if (!state.ranking) return null
  const show = state.ranking === 'posted' || !state.hud.score
  return (
    <button data-nav className="rank-launch" onClick={() => cabinet.dialog(show ? 'ranking' : 'submit')}>
      <Icon name="trophy" />
      {show ? rank.menu : rank.submit}
      {!show && <b>{points(state.hud.score)}</b>}
    </button>
  )
}

function Portrait({ hero }: { hero: FighterId }) {
  const fighter = fighters.find((f) => f.id === hero)!
  return (
    <span className="rank-face" style={{ '--hero': fighter.color } as CSSProperties} title={fighter.name}>
      <img alt={fighter.name} src={'/assets/art/' + hero + '.webp'} />
    </span>
  )
}

function Row({ entry, position, mine = false }: { entry: Entry; position: number; mine?: boolean }) {
  const {
    t: { rank },
  } = useLanguage()
  return (
    <div
      role="listitem"
      data-nav
      tabIndex={0}
      className={'rank-row' + (mine ? ' personal' : '')}
      data-place={position}
    >
      <b className="position">{position}</b>
      <div className="rank-party">
        {entry.names.map((name, i) => (
          <span key={i}>
            <Portrait hero={entry.heroes[i]} />
            {name}
          </span>
        ))}
        {mine && <small>{rank.own}</small>}
      </div>
      <strong>{points(entry.score)}</strong>
      <span>{clock(entry.time)}</span>
    </div>
  )
}

function Scores({ mode, difficulty }: { mode: Mode; difficulty: Difficulty }) {
  const {
    t: { rank },
  } = useLanguage()
  const [board, setBoard] = useState<Board | 'offline'>()
  const [attempt, retry] = useState(0)
  const [page, setPage] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    loadBoard(mode, difficulty, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setBoard(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setBoard('offline')
      })
    return () => controller.abort()
  }, [attempt, mode, difficulty])
  if (!board)
    return (
      <p role="status" className="rank-note">
        {rank.loading}
      </p>
    )
  if (board === 'offline')
    return (
      <div className="rank-note">
        <p role="alert">{rank.offline}</p>
        <button
          data-nav
          className="text-button"
          onClick={() => {
            setBoard(undefined)
            retry(attempt + 1)
          }}
        >
          {rank.retry}
        </button>
      </div>
    )
  const { top, personal } = board
  const pages = Math.ceil(top.length / pageSize)
  const from = page * pageSize
  return (
    <>
      {personal && (personal.rank <= from || personal.rank > from + pageSize) && (
        <div className="rank-personal" role="list">
          <Row position={personal.rank} entry={personal.entry} mine />
        </div>
      )}
      {!top.length ? (
        <div className="rank-note" role="status">
          <Icon name="trophy" />
          <strong>{rank.empty}</strong>
          <p>{rank.claim}</p>
        </div>
      ) : (
        <>
          <div className="rank-row rank-head">
            <span>#</span>
            <span>{mode === 'coop' ? rank.team : rank.fighter}</span>
            <span>{rank.scores}</span>
            <span>{rank.time}</span>
          </div>
          <div className="rank-list" ref={list} aria-live="polite" role="list" aria-label={rank.list}>
            {top.slice(from, from + pageSize).map((entry, i) => (
              <Row key={i} entry={entry} position={from + i + 1} mine={personal?.rank === from + i + 1} />
            ))}
          </div>
          {pages > 1 && (
            <div className="rank-pages">
              <button
                data-nav
                disabled={page === 0}
                aria-label={rank.prev}
                onClick={() => {
                  setPage(page - 1)
                  list.current?.scrollTo(0, 0)
                }}
              >
                ◀
              </button>
              <span>
                {page + 1} / {pages}
              </span>
              <button
                data-nav
                disabled={page === pages - 1}
                aria-label={rank.next}
                onClick={() => {
                  setPage(page + 1)
                  list.current?.scrollTo(0, 0)
                }}
              >
                ▶
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}

function Ranking({ state }: { state: State }) {
  const { t } = useLanguage()
  const [mode, setMode] = useState<Mode>(state.team || state.online ? 'coop' : 'solo')
  const [level, setLevel] = useState(state.difficulty)
  return (
    <>
      <div className="rank-filters">
        <div>
          {(['solo', 'coop'] as const).map((item) => (
            <button
              data-nav
              data-default={item === mode || undefined}
              key={item}
              aria-pressed={item === mode}
              onClick={() => setMode(item)}
            >
              {t.rank[item]}
            </button>
          ))}
        </div>
        <div role="group" aria-label={t.difficulty}>
          {difficulties.map((item) => (
            <button data-nav key={item} aria-pressed={level === item} onClick={() => setLevel(item)}>
              {t.levels[item]}
            </button>
          ))}
        </div>
      </div>
      {state.ranking === 'posted' &&
        level === state.difficulty &&
        mode === (state.team || state.online ? 'coop' : 'solo') && (
          <p className="rank-ok" role="status">
            {t.rank.posted}
          </p>
        )}
      <Scores key={mode + level} mode={mode} difficulty={level} />
    </>
  )
}

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-⌫✓'
function EnterName({ state }: { state: State }) {
  const { t } = useLanguage()
  const r = t.rank
  const guest = state.online?.seat === 1
  const status = state.ranking!
  const [names, setNames] = useState(() => (state.team ? [nickname(0), nickname(1)] : [nickname(0)]))
  const [active, setActive] = useState(0)
  const keys = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const clean = names.map((name) => name.trim().normalize('NFC'))
  const valid = clean.every(validName)
  const waitingForGuest = state.online && !guest && !state.teammate
  const replace = (index: number, value: string) =>
    setNames(names.map((name, i) => (index === i ? value : name)))
  const edit = (letter: string) => {
    if (letter === '✓') {
      if (active === 0 && state.team) {
        setActive(1)
        keys.current?.querySelector('button')?.focus()
      } else button.current?.focus()
    } else
      replace(active, letter === '⌫' ? names[active].slice(0, -1) : (names[active] + letter).slice(0, 10))
  }
  const blocked =
    status === 'waiting' ||
    status === 'posting' ||
    status === 'long' ||
    status === 'left' ||
    status === 'invalid'
  return (
    <>
      <div className="run-points">
        <Portrait hero={fighters[state.selected].id} />
        {(state.team || state.online) && <Portrait hero={fighters[state.partner].id} />}
        <strong>{points(state.hud.score)}</strong>
        <span>{t.levels[state.difficulty]}</span>
      </div>
      {blocked ? (
        <p className="rank-note" role="status">
          {r[status]}
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (valid && !waitingForGuest) void cabinet.publish(clean)
          }}
        >
          <div className="nicknames">
            {names.map((name, i) => (
              <label key={i} data-edit={i === active}>
                <b>{guest ? 2 : i + 1}P</b>
                <input
                  data-nav
                  data-default={(i === 0 && state.device === 'keyboard') || undefined}
                  aria-label={(guest ? 2 : i + 1) + 'P ' + r.nick}
                  placeholder={r.nick}
                  maxLength={10}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={name}
                  onChange={(e) => replace(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') cabinet.closeDialog()
                  }}
                  onFocus={() => setActive(i)}
                />
              </label>
            ))}
            {state.teammate && (
              <span>
                <b>2P</b> {state.teammate.name}
              </span>
            )}
          </div>
          <p className="rank-help">
            {clean.some((name) => name && !validName(name)) ? r.nameError : r.nameHint}
          </p>
          <div ref={keys} className="rank-keys">
            {Array.from(letters, (letter, i) => (
              <button
                key={letter}
                data-nav
                data-letter={i}
                data-default={(i === 0 && state.device !== 'keyboard') || undefined}
                type="button"
                aria-label={letter === '⌫' ? r.del : letter === '✓' ? r.ready : undefined}
                onClick={() => edit(letter)}
              >
                {letter}
              </button>
            ))}
          </div>
          {(waitingForGuest || guest) && (
            <p className="rank-help" role="status">
              {guest ? r.guest : r.host}
            </p>
          )}
          {(status === 'limit' || status === 'offline') && <p role="alert">{r[status]}</p>}
          <button
            ref={button}
            type="submit"
            className="arcade-button primary"
            data-nav
            disabled={!valid || !!waitingForGuest}
          >
            <Icon name="trophy" />
            {guest ? r.send : r.submit}
          </button>
        </form>
      )}
    </>
  )
}

export function RankingDialog({ state }: { state: State }) {
  const { t } = useLanguage()
  const entry = state.dialog === 'submit'
  return (
    <div className="modal-backdrop">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-heading"
        className={'dialog rank-dialog' + (entry ? ' rank-entry' : '')}
      >
        <button
          data-nav
          data-default={
            (entry &&
              state.ranking &&
              ['waiting', 'posting', 'long', 'left', 'invalid'].includes(state.ranking)) ||
            undefined
          }
          className="close"
          aria-label={t.close}
          onClick={() => cabinet.closeDialog()}
        >
          <Icon name="close" />
        </button>
        <div className="small-line">
          <Icon name="trophy" />
          {entry ? 'Bitrot Brawl' : t.rank.list}
        </div>
        <h2 id="dialog-heading">{(entry ? t.rank.tag : t.rank.menu).toUpperCase()}</h2>
        {entry ? <EnterName state={state} /> : <Ranking state={state} />}
      </section>
    </div>
  )
}
