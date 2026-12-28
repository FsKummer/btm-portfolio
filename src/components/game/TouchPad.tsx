import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { controls } from '../../game/systems/input'
import { cabinet } from '../../game/store/cabinet'
import { useLanguage } from './useLanguage'
import { Icon } from './Icon'

export function TouchPad({ armed }: { armed: boolean }) {
  const c = useLanguage().t.controls
  const owner = useRef<number | null>(null)
  const [thumb, setThumb] = useState({ x: 0, y: 0 })
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (owner.current !== e.pointerId) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - box.left - box.width / 2) / (box.width * 0.36)
    const y = (e.clientY - box.top - box.height / 2) / (box.height * 0.36)
    const length = Math.max(1, Math.hypot(x, y))
    const axis = (v: number) => (Math.abs(v) < 0.15 ? 0 : v / length)
    controls.touchMove(axis(x), axis(y))
    setThumb({ x: (x / length) * 17, y: (y / length) * 17 })
  }
  const release = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== owner.current) return
    owner.current = null
    controls.touchMove(0, 0)
    setThumb({ x: 0, y: 0 })
  }
  return (
    <div className="touch-controls" aria-label={c.touchControls}>
      <div
        className="direction-pad"
        role="group"
        aria-label={c.movement}
        onPointerDown={(e) => {
          if (owner.current !== null) return
          e.preventDefault()
          cabinet.device('touch')
          owner.current = e.pointerId
          e.currentTarget.setPointerCapture(e.pointerId)
          move(e)
        }}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <i className="north">▲</i>
        <i className="west">◀</i>
        <i className="east">▶</i>
        <i className="south">▼</i>
        <span className="thumb" style={{ transform: 'translate(' + thumb.x + 'px,' + thumb.y + 'px)' }} />
      </div>
      <div className="action-pad">
        {(['strike', 'jump', 'special', 'throw'] as const).map((a, i) => (
          <button
            key={a}
            disabled={a === 'throw' && !armed}
            aria-label={c.actions[i]}
            className={'action-' + a}
            onPointerDown={(e) => {
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
              controls.touchAction(a, true)
              // A throw is a single tap. The button disables on release of
              // the weapon, potentially before the finger leaves the glass.
              if (a === 'throw') controls.touchAction(a, false)
            }}
            onPointerUp={() => controls.touchAction(a, false)}
            onPointerCancel={() => controls.touchAction(a, false)}
            onLostPointerCapture={() => controls.touchAction(a, false)}
          >
            {i === 2 ? <Icon name="bolt" /> : null}
            {c.buttons[i + 1]}
          </button>
        ))}
      </div>
    </div>
  )
}
