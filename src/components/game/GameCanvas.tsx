import { useEffect, useRef } from 'react'
import type Phaser from 'phaser'
import { useLanguage } from './useLanguage'
import { cabinet } from '../../game/store/cabinet'

export function GameCanvas() {
  const { t } = useLanguage()
  const node = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    let game: Phaser.Game | undefined
    void import('../../game/core/bootGame')
      .then(({ mountGame }) => {
        if (!cancelled && node.current) game = mountGame(node.current)
      })
      .catch(() => {
        if (!cancelled) cabinet.failLoad()
      })
    return () => {
      cancelled = true
      game?.destroy(true)
    }
  }, [])
  return <div className="game-canvas" ref={node} role="img" aria-label={t.arenaImage} />
}
