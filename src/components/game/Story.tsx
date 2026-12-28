import { useCallback, useEffect, useState } from 'react'
import { fighters, portfolio } from '../../game/data/cabinet'
import { cabinet } from '../../game/store/cabinet'
import { audio } from '../../game/systems/audio'
import { useLanguage } from './useLanguage'
import { ScoreButton } from './Ranking'
import { Icon } from './Icon'
import './Story.css'

const opening = ['room', 'door', 'hostage', 'police'] as const
const rescue = ['rescue'] as const
const illustration = (id: string) => '/assets/story/' + id + '.webp'
type Shot = (typeof opening)[number] | 'rescue'

// Keep reading time independent of the combat clock, even if audio is unavailable.
function Picture({ shot, auto, next }: { shot: Shot; auto: boolean; next: () => void }) {
  const { t } = useLanguage()
  const [duration, setDuration] = useState(5500)
  useEffect(() => audio.narrate(shot, (seconds) => setDuration(seconds * 1000 + 400)), [shot])
  useEffect(() => {
    if (!auto) return
    let remaining = duration
    let started = performance.now()
    let timer: number
    const schedule = () => {
      if (document.hidden) {
        window.clearTimeout(timer)
        remaining -= performance.now() - started
      } else {
        started = performance.now()
        timer = window.setTimeout(next, remaining)
      }
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [auto, duration, next])

  return (
    <div className="story-picture">
      <img src={illustration(shot)} alt={t.story.alt[shot]} fetchPriority="high" />
      <span className="story-light" aria-hidden="true" />
      {shot === 'rescue' && <span className="sparks" aria-hidden="true" />}
    </div>
  )
}

type StoryProps = { scene: 'intro' | 'rescue'; selected: number; partner?: number; paused: boolean }
export function Story({ scene, selected, partner, paused }: StoryProps) {
  const { t, language } = useLanguage()
  const s = t.story
  const [index, setIndex] = useState(0)
  const [auto, setAuto] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const intro = scene === 'intro'
  const crew = fighters[selected].name + (partner === undefined ? '' : ' + ' + fighters[partner].name)
  const sequence = intro ? opening : rescue
  const shot = sequence[index]
  const last = index === sequence.length - 1
  const next = useCallback(() => {
    if (last) cabinet.finishStory()
    else setIndex(index + 1)
  }, [index, last])
  const choice = shot === 'police'
  const speaker = choice ? s.officer : shot === 'door' || shot === 'hostage' ? t.captain : portfolio.name
  const location = choice ? s.police : s.room
  const preload = sequence[index + 1] ?? (!intro ? 'gift' : undefined)
  return (
    <section
      className={'stage-view story ' + scene}
      data-shot={shot}
      aria-label={intro ? s.opening : s.rescued}
    >
      {preload && <link rel="preload" as="image" href={illustration(preload)} />}
      <Picture key={language + shot} shot={shot} auto={auto && !choice && !paused} next={next} />
      <div className="story-top">
        <div className="story-place">
          <span className="speed-marks" />
          {intro ? location : crew + ' • ' + t.rescue}
        </div>
        {!choice && (
          <div className="story-controls">
            <button data-nav aria-pressed={auto} onClick={() => setAuto(!auto)} aria-label={s.auto}>
              <Icon name={auto ? 'pause' : 'play'} />
              Auto
            </button>
            {intro && (
              <button data-nav onClick={() => cabinet.finishStory()}>
                {s.skip} <span aria-hidden="true">»</span>
              </button>
            )}
          </div>
        )}
      </div>
      <div className="dialogue">
        {intro && (
          <div className="story-progress" aria-hidden="true">
            {opening.map((id, i) => (
              <i key={id} className={i <= index ? 'lit' : ''} />
            ))}
          </div>
        )}
        <div className="dialogue-text" aria-live="polite" aria-atomic="true">
          <h1>{speaker}</h1>
          <p>{s.lines[shot]}</p>
        </div>
        <button data-nav data-default className="arcade-button secondary" onClick={next}>
          {choice ? s.accept : intro ? s.next : s.home} <Icon name="arrow" />
        </button>
      </div>
    </section>
  )
}

export function Vault({ state }: { state: ReturnType<typeof cabinet.read> }) {
  const { t, language } = useLanguage()
  const s = t.story
  // Only the first arrival after a win plays the handoff. The title shortcut stays quiet.
  useEffect(() => {
    if (cabinet.run?.outcome === 'won') return audio.narrate('gift')
  }, [language])
  return (
    <section className="stage-view won" aria-label={t.vault}>
      <div className="gift-scene">
        <img src={illustration('gift')} alt={s.alt.gift} />
      </div>
      <div className="reward">
        <div className="small-line">
          <Icon name="trophy" /> {s.unlocked}
        </div>
        <h1>{s.saved}</h1>
        <div className="thanks">
          <strong>{portfolio.name}</strong>
          <small>{s.role}</small>
          <p>
            “{s.thanks}
            <br />
            {s.invite}”
          </p>
        </div>
        <ScoreButton state={state} />
        <a data-nav data-default className="arcade-button primary" href={portfolio.cv[language]} download>
          <Icon name="file" /> {s.download}
        </a>
        <a
          data-nav
          className="arcade-button secondary"
          href={portfolio.schedule}
          target="_blank"
          rel="noreferrer"
        >
          <Icon name="clock" /> {s.schedule}
        </a>
        <div className="socials">
          <a data-nav href={portfolio.linkedin} target="_blank" rel="noreferrer">
            LinkedIn ↗
          </a>
          <a data-nav href={portfolio.github} target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
        </div>
        <a data-nav className="email" href={'mailto:' + portfolio.email}>
          <Icon name="mail" /> {portfolio.email}
        </a>
        <button data-nav className="text-button" onClick={() => cabinet.title()}>
          ← {t.title}
        </button>
      </div>
    </section>
  )
}
