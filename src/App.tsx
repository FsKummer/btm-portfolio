import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Arena, Marquee, Overlay, Result, Roster } from './components/game/ArcadeScreens'
import { ControlDeck } from './components/game/ControlDeck'
import { TouchPad } from './components/game/TouchPad'
import { Icon } from './components/game/Icon'
import { cabinet } from './game/store/cabinet'
import { districts } from './game/data/cabinet'
import { controls } from './game/systems/input'
import type { Intent } from './game/systems/input'
import { audio } from './game/systems/audio'
import './App.css'

const scoreText = (n: number) => Math.floor(n).toString().padStart(6, '0')

function navigate(intent: Intent) {
  const state = cabinet.read()
  if (intent === 'back' || intent === 'pause') {
    if (state.dialog) cabinet.dialog(null)
    else if (state.screen === 'play') cabinet.dialog('pause')
    else if (state.screen !== 'title') cabinet.title()
    return
  }
  if (state.screen === 'play' && !state.dialog && !state.loadError) return
  const area = document.querySelector(state.dialog ? '[role="dialog"]' : '.stage-view')
  const targets = Array.from(area?.querySelectorAll<HTMLElement>('[data-nav]') ?? [])
  const active =
    document.activeElement instanceof HTMLElement && targets.includes(document.activeElement)
      ? document.activeElement
      : undefined
  const main = targets.find((el) => el.hasAttribute('data-default')) ?? targets[0]
  if (state.screen === 'select' && !state.dialog && (intent === 'left' || intent === 'right')) {
    cabinet.pick(state.selected + (intent === 'right' ? 1 : -1))
    main?.focus({ preventScroll: true })
    return
  }
  if (intent === 'confirm') {
    ;(active ?? main)?.click()
    return
  }
  const origin = targets.indexOf(active ?? main)
  const step = intent === 'right' || intent === 'down' ? 1 : -1
  targets[(origin + step + targets.length) % targets.length]?.focus({ preventScroll: true })
  audio.effect('select')
}

const touchCapable = navigator.maxTouchPoints > 0 || window.matchMedia('(any-pointer: coarse)').matches

function App() {
  const state = useSyncExternalStore(cabinet.subscribe, cabinet.read)
  const [full, setFull] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const previous = useRef('')
  useEffect(() => controls.attach(navigate), [])
  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  useLayoutEffect(() => {
    const key = state.screen + '/' + (state.dialog ?? '')
    if (key === previous.current) return
    controls.clear()
    if (state.dialog) {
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
  }, [state.screen, state.dialog])
  async function fullscreen() {
    if (expanded) {
      setExpanded(false)
      return
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }
    try {
      if (!document.documentElement.requestFullscreen) {
        setExpanded(true)
        return
      }
      await document.documentElement.requestFullscreen()
    } catch {
      setExpanded(true)
    }
  }
  const playing = state.screen === 'play'
  const status = {
    title: 'Title screen',
    select: 'Player select',
    play: districts[state.hud.stage].name,
    defeat: 'Game over',
    vault: 'Portfolio vault',
  }[state.screen]
  return (
    <div
      className={
        'machine' +
        (touchCapable ? ' touch-capable' : '') +
        (playing ? ' in-game' : '') +
        (expanded ? ' expanded' : '') +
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
              <button
                type="button"
                className="utility"
                aria-label={state.muted ? 'Turn sound on' : 'Mute sound'}
                aria-pressed={!state.muted}
                onClick={() => cabinet.sound()}
              >
                <Icon name={state.muted ? 'mute' : 'speaker'} />
                <span>Sound {state.muted ? 'off' : 'on'}</span>
              </button>
              <button
                type="button"
                className="utility"
                aria-label={full || expanded ? 'Exit fullscreen' : 'Enter fullscreen'}
                onClick={() => void fullscreen()}
              >
                <Icon name="expand" />
                <span>{full || expanded ? 'Exit fullscreen' : 'Fullscreen'}</span>
              </button>
            </div>
          </div>
        </header>
        <main className="page-width cabinet-page">
          <div className="cabinet">
            <div className="scoreboard">
              <div className="scores">
                <span className="score">
                  <b>1UP</b>
                  <strong>{scoreText(state.hud.score)}</strong>
                </span>
                <span className="score high">
                  <Icon name="trophy" />
                  <b>HI-SCORE</b>
                  <strong>{scoreText(state.best)}</strong>
                </span>
              </div>
              <span className="free-play">
                <i />
                Free play
              </span>
            </div>
            <div className="screen" ref={stage} tabIndex={-1}>
              {state.screen === 'title' ? (
                <Marquee unlocked={state.unlocked} />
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
                1 PLAYER <em>/</em> 7 MIN RUN
              </span>
            </div>
          </div>
          {playing && <TouchPad />}
          <div className="reference">
            <ControlDeck device={state.device} />
          </div>
        </main>
        <footer className="page-width">
          <span>© 2026 Felipe Kummer</span>
          <span className="footer-right">
            <i className="palette" aria-hidden="true" />
            CABINET 02 <em>/</em> V1.0
          </span>
        </footer>
      </div>
      {state.dialog && <Overlay state={state} />}
    </div>
  )
}
export default App
