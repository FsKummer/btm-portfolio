import Phaser from 'phaser'
import { districts, enemies } from '../data/cabinet'
import { cabinet } from '../store/cabinet'
import { isStreetActor, streetTexture } from '../systems/fighterAnimation'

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
    for (const district of districts) this.load.image(district.art, '/assets/stages/' + district.art + '.webp')
    const fighter = run.fighter.id
    const keys = Object.keys(enemies).filter((kind) => !isStreetActor(kind))
    if (!isStreetActor(fighter)) keys.push(fighter, fighter + '-walk')
    for (const key of [...keys, streetTexture]) {
      this.load.spritesheet(key, '/assets/sprites/' + key + '.webp', { frameWidth: 192, frameHeight: 144 })
    }
  }

  create() {
    if (!this.failed && cabinet.run) this.scene.start('street')
  }
}
