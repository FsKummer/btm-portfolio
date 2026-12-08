import Phaser from 'phaser'
import { combatTime, isCharge, VIEW_H, VIEW_W } from '../core/combat'
import type { Actor, Combat, Effect, Enemy } from '../core/combat'
import { enemies, isBoss } from '../data/cabinet'
import { cabinet } from '../store/cabinet'
import { controls } from '../systems/input'
import { audio } from '../systems/audio'
import { enemyPose, fighterPose, originalFoe } from '../systems/fighterAnimation'

export class StreetScene extends Phaser.Scene {
  private bg!: Phaser.GameObjects.Image
  private backgroundEnd!: Phaser.GameObjects.Image
  private floor!: Phaser.GameObjects.Graphics
  private ink!: Phaser.GameObjects.Graphics
  private sweep!: Phaser.GameObjects.Text
  private backupSign!: Phaser.GameObjects.Text
  private marker!: Phaser.GameObjects.Text
  private sprites = new Map<number, Phaser.GameObjects.Sprite>()
  private lastStage = -1
  private elapsed = 0
  private hudTick = 0
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor() {
    super('street')
  }

  create() {
    this.lastStage = -1
    this.bg = this.add.image(0, 0, 'voltage-row').setOrigin(0).setDepth(-10)
    this.backgroundEnd = this.add.image(0, 0, 'voltage-row-end').setOrigin(0).setDepth(-9)
    this.floor = this.add.graphics().setDepth(1)
    this.ink = this.add.graphics().setDepth(500)
    const style = {
      fontFamily: '"Press Start 2P", monospace',
      fontSize: '7px',
      color: '#ffebae',
      stroke: '#17101d',
      strokeThickness: 3,
    }
    this.marker = this.add.text(0, 0, '1P', style).setOrigin(0.5, 1).setDepth(510)
    this.sweep = this.add
      .text(0, 0, 'JUMP!', { ...style, color: '#ff9674', fontSize: '9px' })
      .setOrigin(0.5, 1)
      .setDepth(510)
    this.backupSign = this.add
      .text(VIEW_W / 2, 66, 'BACKUP INBOUND', { ...style, color: '#ffc664', fontSize: '9px' })
      .setOrigin(0.5)
      .setDepth(510)
      .setAlpha(0)
    controls.clear()
    cabinet.ready()
  }

  update(_now: number, ms: number) {
    const run = cabinet.run
    if (!run || cabinet.read().screen !== 'play' || cabinet.read().dialog) return
    let dt = Math.min(0.16, ms / 1000)
    const input = controls.sample()
    this.elapsed += dt
    this.hudTick -= dt
    while (dt > 0.00001) {
      const slice = Math.min(dt, 1 / 60)
      run.step(slice, input)
      dt -= slice
    }
    for (const e of run.drainEffects()) this.effect(e, run)
    if (run.outcome !== 'playing') {
      cabinet.ended()
      return
    }
    if (this.lastStage !== run.stage) {
      this.bg.setTexture(run.district.art)
      this.backgroundEnd.setTexture(run.district.art + '-end')
      this.lastStage = run.stage
      cabinet.stageChanged()
    }
    this.bg.x = -Math.round(run.camera)
    this.backgroundEnd.x = this.bg.x + run.district.width - this.backgroundEnd.width
    this.floor.clear()
    this.ink.clear()
    this.sweep.setVisible(false)
    this.weather(run)
    this.drawActor(run.player, run)
    for (const foe of run.foes) this.drawActor(foe, run, foe)
    for (const [id, sprite] of this.sprites) {
      if (id && !run.foes.some((foe) => foe.id === id)) {
        sprite.destroy()
        this.sprites.delete(id)
      }
    }
    if (this.hudTick <= 0) {
      cabinet.sync()
      this.hudTick = 0.08
    }
  }

  private drawActor(actor: Actor, run: Combat, foe?: Enemy) {
    const pose = foe ? enemyPose(foe, this.elapsed) : fighterPose(run)
    let sprite = this.sprites.get(actor.id)
    if (!sprite) {
      sprite = this.add.sprite(0, 0, pose.texture, pose.frame)
      this.sprites.set(actor.id, sprite)
    }
    const boss = isBoss(actor.kind),
      mite = actor.kind === 'mite'
    const scale = actor.kind === 'captain' ? 1.05 : actor.kind === 'marcos' ? 0.96 : mite ? 0.84 : 0.79
    const height = (actor.kind === 'captain' ? 138 : actor.kind === 'marcos' ? 121 : mite ? 72 : 114) * scale
    const x = Math.round(actor.x - run.camera),
      y = Math.round(actor.y)
    const jump = foe ? 0 : run.jumpHeight
    const bob =
      !foe || foe.down > 0 || !originalFoe(foe.kind)
        ? 0
        : foe.walkDistance
          ? Math.abs(Math.sin((foe.walkDistance / enemies[foe.kind].speed) * 12)) * 2.6
          : Math.sin(this.elapsed * 4 + foe.id) * 0.75
    // Phaser mirrors around the frame center. Keep the fighter's ground anchor under the same world point.
    const originX = actor.face < 0 ? sprite.width - 92 : 92
    const windup = foe && originalFoe(foe.kind) && foe.windup > 0
    this.floor
      .fillStyle(0x0a0614, 0.55)
      .fillEllipse(x, y + 1, (boss ? 94 : mite ? 61 : 47) * (1 - jump / 170), boss ? 14 : 9)
    if (foe?.windup && foe.sweep) {
      this.floor.fillStyle(0xee5133, 0.27).fillEllipse(x, y, 274, 105)
      this.floor.lineStyle(2, 0xff9d5b, 0.9).strokeEllipse(x, y, 274, 105)
      this.sweep.setVisible(true).setPosition(x, y - height - 11)
    } else if (foe?.windup && isCharge(foe)) {
      const reach = foe.kind === 'marcos' ? 155 : 120
      const end = x + foe.face * reach
      this.floor.fillStyle(0xff903c, 0.24).fillRect(Math.min(x, end), y - 8, reach, 16)
      this.floor.lineStyle(2, 0xffc464, 0.9).lineBetween(x, y, end, y)
      this.floor.lineBetween(end - foe.face * 9, y - 5, end, y).lineBetween(end, y, end - foe.face * 9, y + 5)
    }
    sprite
      .setTexture(pose.texture, pose.frame)
      .setDisplayOrigin(originX, 142)
      .setFlipX(actor.face < 0)
      .setDepth(y + 10)
      .setScale(scale * (windup ? 1.04 : 1), scale * (windup ? 0.95 : 1))
      .setPosition(x, Math.round(y - jump - bob))
      .setRotation(windup ? -0.09 * actor.face : 0)
      .setAlpha(
        foe?.hp === 0
          ? Math.min(1, foe.down / 0.18)
          : !foe && run.invincible > 0.05 && actor.hurt > 0 && Math.sin(this.elapsed * 54) > 0.2
            ? 0.55
            : 1,
      )
    if (foe && !foe.down && foe.hp > 0 && foe.hp < foe.maxHp && !boss) {
      this.ink.fillStyle(0x201223).fillRect(x - 15, y - height - 5, 30, 3)
      this.ink.fillStyle(0xff8869).fillRect(x - 14, y - height - 4, Math.ceil((28 * foe.hp) / foe.maxHp), 1)
    }
    if (foe?.windup && !foe.sweep) {
      this.ink
        .fillStyle(0xffc063)
        .fillRect(x - 1, y - height - 15, 3, 6)
        .fillRect(x - 1, y - height - 7, 3, 2)
    }
    if (!foe) {
      this.marker.setPosition(x, Math.round(y - height - jump - 5))
      if (run.specialFlash > 0) {
        const progress = 1 - run.specialFlash / combatTime.specialFlash
        const color = Phaser.Display.Color.HexStringToColor(run.fighter.color).color
        this.ink
          .lineStyle(3, color, 1 - progress)
          .strokeEllipse(x, y - 19, 20 + progress * 265, 12 + progress * 97)
        this.ink
          .lineStyle(1, 0xfff0c9, 1 - progress)
          .strokeEllipse(x, y - 24, 25 + progress * 189, 17 + progress * 72)
      }
    }
  }

  private weather(run: Combat) {
    if (this.reduced || run.district.art === 'mainframe') return
    this.ink.lineStyle(1, 0xafc5fa, 0.18)
    for (let i = 0; i < 18; i++) {
      const x = (((i * 97 - run.camera * 0.32 - this.elapsed * 44) % VIEW_W) + VIEW_W) % VIEW_W
      const y = (i * 83 + this.elapsed * 172) % VIEW_H
      this.ink.lineBetween(x, y, x - 2, y + 6)
    }
  }

  private effect(e: Effect, run: Combat) {
    if (e.type === 'stage') {
      this.cameras.main.fadeIn(280, 15, 11, 26)
      return
    }
    if (e.type === 'backup') {
      this.backupSign.setAlpha(1)
      this.tweens.add({ targets: this.backupSign, alpha: 0, delay: 850, duration: 220 })
      return
    }
    if (e.type === 'wave' || e.type === 'win' || e.type === 'lose') return
    const screenPan = 2 * (e.x - run.camera) / VIEW_W - 1
    audio.effect(e.type === 'hit' ? e.impact : e.type, screenPan)
    if (e.type !== 'hit' && e.type !== 'hurt' && e.type !== 'special' && e.type !== 'slam') return
    const big = e.type === 'special' || e.type === 'slam'
    if (!this.reduced && (big || e.type === 'hurt')) this.cameras.main.shake(big ? 120 : 70, 0.004)
    const x = e.x - run.camera,
      y = e.y - (big ? 26 : 43)
    const colors = big ? [0x6ff9ca, 0xfff1c6, 0xffc665] : [0xffe9b4, 0xff8d40, 0xe64254]
    for (let i = 0; i < (this.reduced ? 4 : big ? 18 : 10); i++) {
      const angle = i * 2.399 + this.elapsed,
        dist = (big ? 45 : 21) + (i % 4) * 6
      const spark = this.add
        .rectangle(x, y, i % 3 ? 5 : 9, i % 3 ? 3 : 4, colors[i % 3])
        .setDepth(520)
        .setRotation(angle)
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist * 0.7,
        alpha: 0,
        scale: 0.35,
        duration: big ? 310 : 175,
        onComplete: () => spark.destroy(),
      })
    }
  }
}
