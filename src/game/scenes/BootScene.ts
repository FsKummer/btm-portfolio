import Phaser from 'phaser'
import { districts, enemies, fighters } from '../data/cabinet'
import { cabinet } from '../store/cabinet'

export class BootScene extends Phaser.Scene {
  private failed = false
  constructor() {
    super('boot')
  }

  preload() {
    this.load.on('loaderror', () => {
      this.failed = true
      cabinet.failLoad()
    })
    for (const district of districts) this.load.image(district.art, '/assets/stages/' + district.art + '.webp')
    for (const key of [...fighters.map((f) => f.id), ...Object.keys(enemies)]) {
      this.load.spritesheet(key, '/assets/sprites/' + key + '.webp', { frameWidth: 192, frameHeight: 144 })
    }
  }

  create() {
    if (!this.failed) this.scene.start('street')
  }
}
