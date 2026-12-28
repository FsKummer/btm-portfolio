import Phaser from 'phaser'
import { combatTime, STRIKE_CONTACT, VIEW_W } from '../core/combat'
import type { Combat, Effect, Enemy, Hero } from '../core/combat'
import { canWield, foods, isWeapon, weapons } from '../data/items'
import type { StreetItem, Weapon } from '../data/items'
import { heroGrips, rivalGrips, recoilGrips } from '../data/weaponGrips'
import type { Grip } from '../data/weaponGrips'
import { weaponProgress } from './fighterAnimation'
import { cabinet } from '../store/cabinet'
import { messages } from '../i18n'
import { audio } from './audio'

const sheet = 'street-items'
type ItemEffect = Extract<Effect, { type: 'smash' | 'pickup' | 'worn' }>

export class ItemView {
  private scene: Phaser.Scene
  private reduced: boolean
  private props = new Map<StreetItem, Phaser.GameObjects.Image>()
  private enemyWeapons = new Map<number, Phaser.GameObjects.Image>()
  private airborne: Phaser.GameObjects.Image[] = []
  private held: Phaser.GameObjects.Image[] = []

  constructor(scene: Phaser.Scene, reduced: boolean) {
    this.scene = scene
    this.reduced = reduced
  }

  draw(run: Combat, floor: Phaser.GameObjects.Graphics) {
    this.drawThrows(run, floor)
    for (const [id, sprite] of this.enemyWeapons) {
      if (!run.foes.some((foe) => foe.id === id && foe.weapon)) {
        sprite.destroy()
        this.enemyWeapons.delete(id)
      }
    }
    const nearby = run.players.map((h) => h.nearbyItem)
    for (const [item, sprite] of this.props) {
      if (!run.items.includes(item)) {
        sprite.destroy()
        this.props.delete(item)
      }
    }
    for (const item of run.items) {
      const x = Math.round(item.x - run.camera),
        y = item.y
      let sprite = this.props.get(item)
      if (x < -50 || x > VIEW_W + 50) {
        sprite?.setVisible(false)
        continue
      }
      if (!sprite) {
        sprite = this.scene.add.image(0, 0, sheet)
        this.props.set(item, sprite)
      }
      sprite.setVisible(true)
      const overlap = run.players.some(
        ({ player: p }) => Math.abs(p.x - item.x) < 46 && y > p.y && y - p.y < 46,
      )
      if (item.hp) {
        const frame = (item.kind === 'crate' ? 0 : 2) + (2 - item.hp)
        const shake = this.reduced ? 0 : item.flash * 34 * Math.sin(item.flash * 85)
        floor.fillStyle(0x10081b, 0.58).fillEllipse(x, y + 1, 62, 12)
        const obscures =
          overlap || run.foes.some((f) => f.hp && Math.abs(f.x - item.x) < 46 && y > f.y && y - f.y < 52)
        sprite
          .setFrame(frame)
          .setDisplayOrigin(92, 142)
          .setPosition(x + Math.round(shake), y)
          .setDepth(y + 5)
          .setAlpha(obscures ? 0.53 : 1)
        continue
      }
      const drop = item.content
      const gear = isWeapon(drop)
      const width = gear ? 61 : 31
      floor.fillStyle(0x10081b, 0.72).fillEllipse(x, y, width, 6)
      if (nearby.includes(item)) {
        // Small marks on the pavement identify the target when two drops overlap.
        floor.fillStyle(gear ? 0xffcc59 : 0x65ffd0)
        for (const side of [-1, 1]) floor.fillRect(x + side * Math.ceil(width / 2 + 4) - 3, y, 6, 2)
      }
      sprite
        .setFrame(gear ? weapons[drop].frame : foods[drop].frame)
        .setDisplayOrigin(92, 142)
        .setScale(gear ? 0.75 : 1)
        .setPosition(x, y)
        .setDepth(y + 7)
        .setAlpha(1)
    }
  }

  private drawThrows(run: Combat, floor: Phaser.GameObjects.Graphics) {
    while (this.airborne.length > run.thrown.length) this.airborne.pop()?.destroy()
    for (const [i, shot] of run.thrown.entries()) {
      const sprite = (this.airborne[i] ??= this.scene.add.image(0, 0, sheet))
      const x = Math.round(shot.x - run.camera)
      const y = Math.round(shot.y - shot.height)
      const lift = Math.min(1, shot.height / 38)
      // Level the shaft as it lands so it meets the horizontal pickup sprite.
      const spin = this.reduced ? 0 : shot.age * (shot.kind === 'bat' ? 940 : 800)
      const angle = spin + (1 - lift) * (Math.round(spin / 180) * 180 - spin)
      floor.fillStyle(0x10081b, 0.66).fillEllipse(x, shot.y, 61 - lift * 33, 6)
      if (!this.reduced && !shot.deflected) {
        const side = -shot.face
        const color = shot.thrower !== 'player' ? 0xff6048 : shot.kind === 'bat' ? 0xffc35c : 0x8df3ff
        floor
          .lineStyle(2, color, 0.7 * lift)
          .lineBetween(x + side * 24, y - 4, x + side * 53, y - 4)
          .lineBetween(x + side * 32, y + 4, x + side * 69, y + 4)
      }
      sprite
        .setFrame(weapons[shot.kind].frame)
        .setDisplayOrigin(92, 134)
        .setPosition(x, y - Math.round(6 * (1 - lift)))
        .setScale(0.75 + 0.25 * lift, 0.75 - 0.07 * lift)
        .setAngle(shot.face > 0 ? angle : 180 - angle)
        .setDepth(shot.y + 11)
    }
  }

  drawWeapon(run: Hero, hero: Phaser.GameObjects.Sprite) {
    const held = (this.held[run.slot] ??= this.scene.add.image(0, 0, sheet, 8))
    const kind = run.swingTime ? run.swingWeapon : run.weapon?.kind
    if (!kind) {
      held.setVisible(false)
      return
    }
    const frame = Number(hero.frame.name)
    const grip = heroGrips[run.fighter.id][frame]
    const t = weaponProgress(run)
    let angle = grip[2]
    if (frame === 1) angle += 72 * (t / STRIKE_CONTACT) ** 3
    if (frame === 2) angle += (t - STRIKE_CONTACT) * 76
    if (frame === 3) angle += (t - 0.56) * 53
    if (frame === 7) {
      const rise = (run.crouchTime - combatTime.crouchRise) / (combatTime.crouch - combatTime.crouchRise)
      angle -= 38 * rise
    }
    this.positionWeapon(held, hero, kind, grip, angle)
    return held
  }

  drawEnemyWeapon(foe: Enemy, body: Phaser.GameObjects.Sprite) {
    if (!foe.weapon || !canWield(foe.kind)) return
    let sprite = this.enemyWeapons.get(foe.id)
    if (foe.down) {
      sprite?.setVisible(false)
      return
    }
    if (!sprite) {
      sprite = this.scene.add.image(0, 0, sheet)
      this.enemyWeapons.set(foe.id, sprite)
    }
    const grip = foe.hurt ? recoilGrips[foe.kind] : rivalGrips[foe.kind][Number(body.frame.name)]
    let angle = grip[2]
    if (foe.windup && Number(body.frame.name) === 1) angle += 72 * (1 - foe.windup / foe.windupTotal) ** 3
    else if (foe.action && !foe.hurt) angle = -8 + 49 * (1 - foe.action / combatTime.enemyStrike)
    this.positionWeapon(sprite, body, foe.weapon, grip, angle)
  }

  private positionWeapon(
    sprite: Phaser.GameObjects.Image,
    body: Phaser.GameObjects.Sprite,
    kind: Weapon,
    [dx, dy]: Grip,
    angle: number,
  ) {
    const direction = body.flipX ? -1 : 1
    sprite
      .setVisible(true)
      .setFrame(weapons[kind].frame)
      .setDisplayOrigin(kind === 'bat' ? 68 : 61, 134)
      .setScale(1, 0.68)
      .setAngle(direction > 0 ? angle : 180 - angle)
      .setDepth(body.depth - 0.1)
      .setAlpha(body.alpha)
      .setPosition(Math.round(body.x + dx * direction * body.scaleX), Math.round(body.y - dy * body.scaleY))
  }

  effect(e: ItemEffect, run: Combat) {
    const x = e.x - run.camera
    const pan = (2 * x) / VIEW_W - 1
    if (e.type === 'smash') {
      const wood = e.kind === 'crate'
      audio.effect(e.broken ? e.kind : wood ? 'bat' : 'pipe', pan)
      const colors = wood ? [0xffd275, 0xc97430, 0x8f481a] : [0xff553a, 0xffb65c, 0xc1d8ef]
      if (e.broken) {
        const wreck = this.scene.add
          .image(x, e.y, sheet, wood ? 10 : 11)
          .setDisplayOrigin(92, 142)
          .setDepth(3)
        this.scene.tweens.add({
          targets: wreck,
          alpha: 0,
          duration: 650,
          onUpdate: () => wreck.setX(Math.round(e.x - run.camera)),
          onComplete: () => wreck.destroy(),
        })
      }
      for (let i = 0; i < (this.reduced ? 3 : e.broken ? 12 : 5); i++) {
        const chip = this.scene.add.rectangle(x, e.y - 32, 5 + (i % 4) * 3, 4, colors[i % 3]).setDepth(480)
        const dx = Math.cos(i * 2.4) * (e.broken ? 46 : 20)
        this.scene.tweens.add({
          targets: chip,
          x: x + dx,
          y: e.y - 41 - (i % 5) * 9,
          rotation: dx / 5,
          alpha: 0,
          duration: this.reduced ? 105 : 245 + (i % 3) * 40,
          onComplete: () => chip.destroy(),
        })
      }
      return
    }
    const broken = e.type === 'worn'
    audio.effect(broken ? (e.kind === 'bat' ? 'crate' : 'barrel') : 'pickup', pan)
    const t = messages[cabinet.read().language]
    const message = broken
      ? t.broken[e.kind]
      : isWeapon(e.item)
        ? t.items[e.item] + ' x' + e.amount
        : '+' + e.amount + ' ' + t.hp
    const label = this.scene.add
      .text(Phaser.Math.Clamp(x, 65, VIEW_W - 65), e.y - 122, message.toUpperCase(), {
        fontFamily: '"Press Start 2P", monospace',
        fontSize: '9px',
        stroke: '#17101d',
        strokeThickness: 4,
        color: broken ? '#ff8869' : isWeapon(e.item) ? '#ffda71' : '#76ffbd',
      })
      .setOrigin(0.5, 1)
      .setDepth(515)
    const food =
      !broken &&
      !isWeapon(e.item) &&
      this.scene.add
        .image(label.x - label.width / 2 - 13, label.y + 2, sheet, foods[e.item].frame)
        .setDisplayOrigin(92, 142)
        .setScale(0.66)
        .setDepth(515)
    this.scene.tweens.add({
      targets: food ? [label, food] : label,
      y: this.reduced ? '+=0' : '-=18',
      alpha: 0,
      delay: 380,
      duration: 420,
      onComplete: () => {
        label.destroy()
        if (food) food.destroy()
      },
    })
  }
}
