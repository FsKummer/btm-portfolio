import Phaser from 'phaser'
import { districts, enemies } from '../data/cabinet'
import { weaponUsers } from '../data/items'
import { cabinet } from '../store/cabinet'

export class BootScene extends Phaser.Scene {
  private failed = false
  constructor() {
    super('boot')
  }

  preload() {
    const run = cabinet.run
    if (!run) return
    this.load.on('loaderror', () => {
      this.failed = true
      cabinet.failLoad()
    })
    for (const district of districts) {
      this.load.image(district.art, '/assets/stages/' + district.art + '-street.webp')
    }
    const keys = [
      ...Object.keys(enemies),
      ...weaponUsers.map((id) => id + '-weapon'),
      'knockdowns',
      'street-items',
    ]
    for (const {
      fighter: { id },
    } of run.players) {
      keys.push(id, id + '-moves', id + '-weapon')
      if (id !== 'roxy') keys.push(id + '-walk', id + '-combat')
    }
    for (const key of new Set(keys)) {
      this.load.spritesheet(key, '/assets/sprites/' + key + '.webp', { frameWidth: 192, frameHeight: 144 })
    }
  }

  create() {
    if (!this.failed && cabinet.run) this.scene.start('street')
  }
}
