import { useRef, useState } from 'react'
import { fighters } from '../../game/data/cabinet'
import { cabinet } from '../../game/store/cabinet'
import { seats } from '../../game/systems/team'
import { Icon } from './Icon'
import { LanguageOptions } from './LanguageMenu'
import { useLanguage } from './useLanguage'
import './OnlineCoop.css'

type State = ReturnType<typeof cabinet.read>

export function Signal() {
  return (
    <svg aria-hidden="true" width="17" height="15" viewBox="0 0 17 15" fill="currentColor">
      <path d="M0 9h3v6H0zm5-4h3v10H5zm5-3h3v13h-3zm5-2h2v15h-2z" />
    </svg>
  )
}

export function Lobby({ lobby }: { lobby: NonNullable<State['lobby']> }) {
  const { t } = useLanguage()
  const o = t.online
  const { invite, error, connecting, url } = lobby
  const field = useRef<HTMLInputElement>(null)
  const [copy, setCopy] = useState<'copy' | 'copied' | 'manual'>('copy')
  async function copyLink() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopy('copied')
    } catch {
      field.current?.focus()
      field.current?.select()
      setCopy('manual')
    }
  }
  if (error)
    return (
      <>
        <p role="alert">{o[error]}</p>
        <div className="menu-actions">
          {(error === 'offline' || error === 'closed') && (
            <button
              data-nav
              data-default
              className="arcade-button primary"
              onClick={() => cabinet.connect(invite)}
            >
              {o.again}
            </button>
          )}
          <button
            data-nav
            data-default
            className="arcade-button secondary"
            onClick={() => cabinet.closeDialog()}
          >
            {t.back}
          </button>
        </div>
      </>
    )
  if (connecting)
    return (
      <p role="status" className="link-status">
        <Signal />
        {o.connecting}
      </p>
    )
  return (
    <>
      <div className="lobby-seats" role="status">
        <span data-seat="0">
          <b>1P</b> {invite ? o.host : o.you}
        </span>
        <Signal />
        <span data-seat="1">
          <b>2P</b> {invite ? o.you : o.waiting}
        </span>
      </div>
      <p>{invite ? o.invited : o.invite}</p>
      {url && (
        <input
          ref={field}
          className="invite-url"
          aria-label={o.link}
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.currentTarget.select()}
        />
      )}
      {invite && <LanguageOptions compact />}
      <div className="menu-actions">
        {invite ? (
          <button
            data-default
            data-nav
            className="arcade-button primary"
            onClick={() => cabinet.connect(invite)}
          >
            <Icon name="play" />
            {o.join}
          </button>
        ) : (
          <>
            <button data-nav data-default className="arcade-button primary" onClick={copyLink}>
              <Icon name="file" />
              {copy === 'copied' ? o.copied : o.copy}
            </button>
            {typeof navigator.share === 'function' && (
              <button
                data-nav
                className="arcade-button secondary"
                onClick={() => void navigator.share({ title: 'Bitrot Brawl', url }).catch(() => {})}
              >
                {o.share}
              </button>
            )}
          </>
        )}
      </div>
      {copy === 'manual' && <p role="status">{o.manual}</p>}
      <p className="link-note">{o.privacy}</p>
    </>
  )
}

export function OnlineRoster({ state }: { state: State }) {
  const { t } = useLanguage()
  const o = t.online
  const online = state.online!
  return (
    <div className="team-roster online-roster" aria-live="polite">
      {seats.map((seat) => {
        const me = online.seat === seat
        const ready = me ? online.ready : online.peerReady
        const fighter = fighters[seat ? state.partner : state.selected]
        return (
          <div className="seat-pick" key={seat} data-seat={seat} data-ready={ready}>
            <b>{seat + 1}P</b>
            <span>
              {fighter.name}
              <small>
                {me ? o.you : o.friend} · {ready ? t.ready : o.choosing}
              </small>
            </span>
          </div>
        )
      })}
    </div>
  )
}
