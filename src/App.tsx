import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Arena, Marquee, Overlay, Result, Roster } from './components/game/ArcadeScreens'
import { Story, Vault } from './components/game/Story'
import { LanguageButton } from './components/game/LanguageMenu'
import { LanguageContext } from './components/game/useLanguage'
import { ControlDeck } from './components/game/ControlDeck'
import { TouchPad } from './components/game/TouchPad'
import { Icon } from './components/game/Icon'
import { cabinet } from './game/store/cabinet'
import { messages } from './game/i18n'
import { districts } from './game/data/cabinet'
import { difficulties } from './game/data/difficulty'
import { controls } from './game/systems/input'
import type { Seat } from './game/systems/team'
import type { Intent } from './game/systems/input'
import { audio } from './game/systems/audio'
import './App.css'
import './Fullscreen.css'

const scoreText = (n: number) => Math.floor(n).toString().padStart(6, '0')

function navigate(intent: Intent, seat: Seat = 0) {
  const state = cabinet.read()
  if (intent === 'back' || intent === 'pause') {
    if (state.dialog) cabinet.closeDialog()
    else if (state.screen === 'play') cabinet.dialog('pause')
    else if (state.screen === 'intro' || state.screen === 'rescue') cabinet.finishStory()
    else if (state.screen !== 'title') cabinet.title()
    return
  }
  if (state.screen === 'play' && !state.dialog && !state.loadError) return
  const area = document.querySelector(state.dialog ? '[role="dialog"]' : '.stage-view')
  const targets = Array.from(area?.querySelectorAll<HTMLElement>('[data-nav]:not(:disabled)') ?? [])
  // The masthead language picker is reachable with the D-pad from the title menu.
  if (!state.dialog && state.screen === 'title') {
    const configure = document.querySelector<HTMLElement>('.reference .configure')
    if (configure?.offsetWidth) targets.push(configure)
    const size = document.querySelector<HTMLElement>('.screen-size')
    if (size?.offsetWidth) targets.push(size)
    const picker = document.getElementById('language-button')
    if (picker?.offsetWidth) targets.push(picker)
  }
  const active =
    document.activeElement instanceof HTMLElement && targets.includes(document.activeElement)
      ? document.activeElement
      : undefined
  const main = targets.find((el) => el.hasAttribute('data-default')) ?? targets[0]
  if (state.screen === 'select' && !state.dialog && intent !== 'confirm') {
    if (state.online) seat = state.online.seat
    if (intent === 'left' || intent === 'right')
      cabinet.pick((seat ? state.partner : state.selected) + (intent === 'right' ? 1 : -1), seat)
    else {
      const index = difficulties.indexOf(state.difficulty) + (intent === 'up' ? 1 : -1)
      cabinet.setDifficulty(difficulties[(index + difficulties.length) % difficulties.length])
    }
    main?.focus({ preventScroll: true })
    return
  }
  if (intent === 'confirm') {
    ;(active ?? main)?.click()
    return
  }
  // Move vertically by whole rows on the arcade name pad.
  if (active?.hasAttribute('data-letter') && (intent === 'up' || intent === 'down')) {
    const index = Number(active.dataset.letter) + (intent === 'up' ? -10 : 10)
    const key = area?.querySelector<HTMLElement>('[data-letter="' + index + '"]')
    const field = area?.querySelector<HTMLElement>(
      index < 0 ? '[data-edit="true"] input' : 'button[type="submit"]:enabled',
    )
    const target = key ?? field
    if (target) {
      target.focus()
      audio.effect('select')
      return
    }
  }
  const origin = targets.indexOf(active ?? main)
  const step = intent === 'right' || intent === 'down' ? 1 : -1
  const next = targets[(origin + step + targets.length) % targets.length]
  next?.focus({ preventScroll: true })
  if (state.dialog || next?.classList.contains('configure')) next?.scrollIntoView({ block: 'nearest' })
  audio.effect('select')
}

const touchCapable = navigator.maxTouchPoints > 0 || window.matchMedia('(any-pointer: coarse)').matches

function App() {
  const state = useSyncExternalStore(cabinet.subscribe, cabinet.read)
  const t = messages[state.language]
  useLayoutEffect(() => {
    document.documentElement.lang = state.language
  }, [state.language])
  const [full, setFull] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const previous = useRef('')
  useEffect(() => controls.attach(navigate), [])
  useEffect(() => {
    cabinet.invitation()
    const leave = () => {
      const { online, lobby } = cabinet.read()
      if (online || lobby) cabinet.title()
    }
    window.addEventListener('hashchange', cabinet.invitation)
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('hashchange', cabinet.invitation)
      window.removeEventListener('pagehide', leave)
    }
  }, [])
  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  useLayoutEffect(() => {
    const current = cabinet.read()
    if (!current.dialog && current.screen === 'play') stage.current?.focus({ preventScroll: true })
    if (!full || document.fullscreenElement) return
    const exit = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && !cabinet.read().dialog) {
        event.stopImmediatePropagation()
        setFull(false)
      }
    }
    window.addEventListener('keydown', exit, true)
    return () => window.removeEventListener('keydown', exit, true)
  }, [full])
  const connecting = state.lobby?.connecting
  const waitingForPad = state.dialog === 'team' && state.team?.includes(null)
  useLayoutEffect(() => {
    const key =
      state.screen +
      '/' +
      (state.dialog ?? '') +
      (state.dialog === 'controls' ? state.editorSeat : waitingForPad || connecting ? 'pending' : '')
    if (key === previous.current) return
    controls.clear()
    if (state.dialog) {
      if (previous.current === state.screen + '/')
        lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      document
        .querySelector<HTMLElement>(
          state.dialog === 'guide' ? '#dialog-heading' : '[role="dialog"] [data-default]',
        )
        ?.focus({ preventScroll: true })
    } else if (state.screen === 'play') stage.current?.focus({ preventScroll: true })
    else if (
      previous.current &&
      previous.current.startsWith(state.screen + '/') &&
      lastFocus.current?.isConnected
    ) {
      lastFocus.current.focus({ preventScroll: true })
    } else if (previous.current && cabinet.read().device !== 'touch') {
      stage.current?.querySelector<HTMLElement>('[data-default]')?.focus({ preventScroll: true })
    }
    if (
      !state.dialog &&
      previous.current &&
      !previous.current.startsWith(state.screen + '/') &&
      (stage.current?.getBoundingClientRect().top ?? 0) < 0
    ) {
      window.scrollTo(0, 0)
    }
    previous.current = key
  }, [state.screen, state.dialog, state.editorSeat, waitingForPad, connecting])
  async function fullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else if (full) {
      setFull(false)
    } else {
      try {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      } catch {
        // Embedded browsers and some touch devices only allow a viewport-sized game.
        setFull(true)
      }
    }
  }
  const playing = state.screen === 'play'
  const coop = state.team || state.online
  const status = state.screen === 'play' ? t.districts[state.hud.stage] : t[state.screen]
  return (
    <LanguageContext value={state.language}>
      <div
        className={
          'machine' +
          (touchCapable ? ' touch-capable' : '') +
          (playing ? ' in-game' : '') +
          (coop ? ' coop' : '') +
          (state.online ? ' online' : '') +
          (full ? ' immersive' : '') +
          (state.device === 'touch' ? ' using-touch' : '')
        }
      >
        <div inert={state.dialog !== null}>
          <header className="mast">
            <div className="page-width mast-inner">
              <div className="brand" aria-label="Kummer Arcade">
                <Icon name="cabinet" />
                <span>
                  KUMMER<span className="brand-accent">ARCADE</span>
                </span>
              </div>
              <div className="utilities">
                <LanguageButton />
                <button
                  type="button"
                  className="utility"
                  aria-label={state.muted ? t.unmute : t.mute}
                  aria-pressed={!state.muted}
                  onClick={() => cabinet.sound()}
                >
                  <Icon name={state.muted ? 'mute' : 'speaker'} />
                  <span>{state.muted ? t.soundOff : t.soundOn}</span>
                </button>
                <button
                  type="button"
                  className="utility screen-size"
                  aria-label={full ? t.exitFull : t.enterFull}
                  onClick={() => void fullscreen()}
                >
                  <Icon name="expand" />
                  <span>{full ? t.exitFull : t.fullscreen}</span>
                </button>
              </div>
            </div>
          </header>
          <main className="page-width cabinet-page">
            {playing && full && (
              <div
                aria-hidden="true"
                className="street-ambient"
                style={{
                  backgroundImage: 'url(/assets/stages/' + districts[state.hud.stage].art + '-street.webp)',
                }}
              />
            )}
            <div className="cabinet">
              <div className="scoreboard">
                <div className="scores">
                  <span className="score">
                    <b>{coop ? t.coop.score.toUpperCase() : '1UP'}</b>
                    <strong>{scoreText(state.hud.score)}</strong>
                  </span>
                  <span className="score high">
                    <Icon name="trophy" />
                    <b>{t.high}</b>
                    <strong>{scoreText(state.best)}</strong>
                  </span>
                </div>
                <span className="free-play">
                  <i />
                  {playing || state.screen === 'defeat' ? t.levels[state.difficulty] : t.free}
                </span>
              </div>
              <div className="screen" ref={stage} tabIndex={-1}>
                {state.screen === 'title' ? (
                  <Marquee unlocked={state.unlocked} />
                ) : state.screen === 'intro' || state.screen === 'rescue' ? (
                  <Story
                    scene={state.screen}
                    selected={state.selected}
                    partner={coop ? state.partner : undefined}
                    paused={state.dialog !== null}
                  />
                ) : state.screen === 'vault' ? (
                  <Vault state={state} />
                ) : state.screen === 'select' ? (
                  <Roster state={state} />
                ) : playing ? (
                  <Arena state={state} />
                ) : (
                  <Result state={state} />
                )}
              </div>
              <div className="bezel">
                <span>
                  <i />
                  {status}
                </span>
                <span className="vent" aria-hidden="true" />
                <span>
                  {coop ? t.coop.players : t.player} <em>/</em> {t.run}
                </span>
              </div>
            </div>
            {playing && !state.team && (
              <TouchPad armed={!!(state.online?.seat ? state.partnerHud : state.hud)?.weapon} />
            )}
            <div className="reference">
              <ControlDeck key={state.team ? 'team' : state.device} state={state} />
            </div>
          </main>
          <footer className="page-width">
            <span>© 2026 Felipe Kummer</span>
            <span className="footer-right">
              <i className="palette" aria-hidden="true" />
              {t.cabinet} 02 <em>/</em> V1.0
            </span>
          </footer>
        </div>
        {state.dialog && <Overlay state={state} full={full} toggleFull={fullscreen} />}
      </div>
    </LanguageContext>
  )
}
export default App
