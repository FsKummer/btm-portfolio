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
    // StreetScene fits the camera to the arena without changing the combat coordinates.
    scale: { mode: Phaser.Scale.NONE },
    scene: [BootScene, StreetScene],
  })
}
