import Phaser from 'phaser'
import { BootScene } from '../scenes/BootScene'
import { StreetScene } from '../scenes/StreetScene'
import { VIEW_H, VIEW_W } from './combat'

export function mountGame(parent: HTMLDivElement) {
  return new Phaser.Game({
    type: Phaser.CANVAS,
    parent,
    width: VIEW_W,
    height: VIEW_H,
    pixelArt: true,
    roundPixels: true,
    backgroundColor: '#100e17',
    banner: false,
    autoFocus: false,
    audio: { noAudio: true },
    input: { keyboard: false, mouse: false, touch: false },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [BootScene, StreetScene],
  })
}
