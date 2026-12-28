import Phaser from 'phaser'
import { clamp, combatTime, STRIKE_CONTACT, MAX_VIEW_HEIGHT, VIEW_H, VIEW_W } from '../core/combat'
import type { Actor, Combat, Effect, Enemy, Hero } from '../core/combat'
import { districtStarts, enemies, isBoss } from '../data/cabinet'
import { messages } from '../i18n'
import { cabinet } from '../store/cabinet'
import { controls } from '../systems/input'
import { audio } from '../systems/audio'
import { ItemView } from '../systems/itemView'
import { SpecialView } from '../systems/specialView'
import {
  enemyPose,
  fighterPose,
  launchHeight,
  originalFoe,
  recoilFrame,
  waspHeight,
} from '../systems/fighterAnimation'

export class StreetScene extends Phaser.Scene {
  private backdrop!: Phaser.GameObjects.Image
  private curtain!: Phaser.GameObjects.Rectangle
  private floor!: Phaser.GameObjects.Graphics
  private ink!: Phaser.GameObjects.Graphics
  private backupSign!: Phaser.GameObjects.Text
  private markers!: Phaser.GameObjects.Text[]
  private items!: ItemView
  private specials!: SpecialView[]
  private sprites = new Map<number, Phaser.GameObjects.Sprite>()
  private lastStage = -1
  private elapsed = 0
  private hudTick = 0
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor() {
    super('street')
  }

  create() {
    const run = cabinet.run
    if (!run) return
    this.lastStage = -1
    this.backdrop = this.add
      .image(districtStarts[run.stage] - Math.round(run.camera), VIEW_H, run.district.art)
      .setOrigin(0, 1)
      .setDepth(-10)
    this.curtain = this.add
      .rectangle(0, VIEW_H, VIEW_W, MAX_VIEW_HEIGHT, 0x100e17)
      .setOrigin(0, 1)
      .setDepth(600)
      .setAlpha(0)
    this.floor = this.add.graphics().setDepth(1)
    this.ink = this.add.graphics().setDepth(500)
    this.items = new ItemView(this, this.reduced)
    this.specials = run.players.map((h) => new SpecialView(this, this.reduced, h.slot))
    const style = {
      fontFamily: '"Press Start 2P", monospace',
      fontSize: '7px',
      color: '#ffebae',
      stroke: '#17101d',
      strokeThickness: 3,
    }
    this.markers = run.players.map(({ slot }) =>
      this.add
        .text(0, 0, slot + 1 + 'P', {
          ...style,
          color: slot ? '#7febff' : run.players.length > 1 ? '#ff9771' : style.color,
        })
        .setOrigin(0.5, 1)
        .setDepth(510),
    )
    this.backupSign = this.add
      .text(VIEW_W / 2, 66, '', { ...style, color: '#ffc664', fontSize: '9px' })
      .setOrigin(0.5)
      .setDepth(510)
      .setAlpha(0)
    // Lock the floor to the bottom edge. Only the skyline changes height, never the fighters,
    // the lane coordinates or the visible horizontal range used to spawn rivals.
    const host = this.game.canvas.parentElement!
    const fit = () => {
      const box = host.getBoundingClientRect()
      if (!box.width || !box.height) return
      const height = Phaser.Math.Clamp(Math.round((VIEW_W * box.height) / box.width), 270, MAX_VIEW_HEIGHT)
      if (height !== this.scale.height) this.scale.resize(VIEW_W, height)
      this.cameras.main.scrollY = VIEW_H - height
      this.backdrop.scaleY = Math.max(1, height / VIEW_H)
      this.backupSign.y = VIEW_H - height + 66
    }
    const observer = new ResizeObserver(fit)
    observer.observe(host)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => observer.disconnect())
    this.events.once(Phaser.Scenes.Events.DESTROY, () => observer.disconnect())
    fit()
    controls.clear()
    cabinet.ready()
  }

  update(now: number, ms: number) {
    const run = cabinet.run
    const { screen, dialog, hud, partnerHud, online } = cabinet.read()
    if (!run || screen !== 'play' || dialog) return
    let dt = Math.min(0.16, ms / 1000)
    this.elapsed += dt
    this.hudTick -= dt
    if (online) {
      cabinet.onlineStep(dt, () => controls.sample())
    } else {
      const input = controls.sample(0)
      const partner = run.players[1] && controls.sample(1)
      while (dt > 0.00001) {
        const slice = Math.min(dt, 1 / 60)
        run.step(slice, input, partner)
        dt -= slice
      }
    }
    const effects = run.drainEffects()
    for (const h of run.players) {
      if (online && h.slot !== online.seat) continue
      const own = effects.filter((e) => e.slot === h.slot)
      controls.haptics[online ? 0 : h.slot].update(now, own, h.fighter.id)
    }
    for (const e of effects) {
      const targets = effects.reduce((n, hit) => n + Number(hit.type === 'hit' && hit.slot === e.slot), 0)
      this.effect(e, run, targets)
    }
    if (run.outcome !== 'playing') {
      cabinet.ended()
      return
    }
    if (this.lastStage !== run.stage) {
      this.lastStage = run.stage
      this.backdrop.setTexture(run.district.art)
      cabinet.stageChanged()
    }
    this.backdrop.x = districtStarts[run.stage] - Math.round(run.camera)
    this.curtain.setAlpha(run.districtFade)
    this.floor.clear()
    this.ink.clear()
    this.weather(run)
    this.items.draw(run, this.floor)
    for (const h of run.players) this.drawActor(h.player, h)
    for (const foe of run.foes) this.drawActor(foe, run.players[foe.reactedBy ?? 0], foe)
    for (const bolt of run.bolts) {
      const x = Math.round(bolt.x - run.camera),
        y = Math.round(bolt.y - 44)
      const tail = Math.sign(bolt.vx)
      this.ink
        .fillStyle(0x0a1938, 0.9)
        .fillCircle(x, y, 8)
        .fillStyle(0x00d5ff, 0.5)
        .fillRect(x - tail * 25, y - 2, tail * 25, 4)
        .fillStyle(0x29daff)
        .fillCircle(x, y, 6)
        .fillStyle(0xeaffff)
        .fillCircle(x, y, 3)
        .fillRect(x - tail * 14, y - 1, tail * 14, 2)
    }
    for (const [id, sprite] of this.sprites) {
      if (id > 0 && !run.foes.some((foe) => foe.id === id)) {
        sprite.destroy()
        this.sprites.delete(id)
      }
    }
    // Show each fighter's readiness and equipment changes on the frame they happen.
    if (
      this.hudTick <= 0 ||
      run.players.some((h) => {
        const previous = h.slot ? partnerHud : hud
        return (
          Boolean(previous?.special) !== Boolean(h.specialTime) ||
          previous?.weapon !== h.weapon ||
          previous?.pickup !== h.nearbyItem?.content
        )
      })
    ) {
      cabinet.sync()
      this.hudTick = 0.08
    }
  }

  private drawActor(actor: Actor, run: Hero, foe?: Enemy) {
    const pose = foe ? enemyPose(foe, this.elapsed) : fighterPose(run)
    let sprite = this.sprites.get(actor.id)
    if (!sprite) {
      sprite = this.add.sprite(0, 0, pose.texture, pose.frame)
      this.sprites.set(actor.id, sprite)
    }
    const boss = isBoss(actor.kind)
    const low = actor.kind === 'mite' || actor.kind === 'hound'
    const wasp = actor.kind === 'wasp'
    const scale = actor.kind === 'captain' ? 1.05 : actor.kind === 'marcos' ? 0.96 : low || wasp ? 0.84 : 0.79
    const height =
      (actor.kind === 'captain' ? 138 : actor.kind === 'marcos' ? 121 : low ? 72 : wasp ? 82 : 114) * scale
    let x = Math.round(actor.x - run.camera)
    const y = Math.round(actor.y)
    let jump = foe ? 0 : run.jumpHeight
    const recoil = !foe && run.player.hurt ? recoilFrame(run) : 0
    if (!foe && run.knockedDown) {
      const t = Math.min(1, run.fallTime / combatTime.fallContact)
      jump = 4 * 24 * t * (1 - t)
      // Keep the head and trailing boot inside the playfield at a wall.
      const inset = [34, 50, 62, 34][recoil]
      x = Phaser.Math.Clamp(x, inset, VIEW_W - inset)
    }
    if (!foe && run.swingTime) {
      // Shift weight into contact and ease back into the next punch.
      const t = run.strikeProgress
      const extension =
        t < STRIKE_CONTACT ? t / STRIKE_CONTACT : 1 - (t - STRIKE_CONTACT) / (1 - STRIKE_CONTACT)
      const stride = run.swingWeapon ? 12 : [0, 5, 9, 15][run.attackStep]
      x += actor.face * Math.round(extension * extension * stride)
    }
    if (foe && wasp) jump = waspHeight(foe, this.elapsed)
    if (foe?.kind === 'hound' && foe.lunge) jump = 19 * Math.sin((Math.PI * foe.lunge) / combatTime.pounce)
    if (foe?.launch) jump += launchHeight(foe)
    const reaction = this.reduced || !foe?.launch ? undefined : foe.reaction
    if (reaction === 'volt') x += Math.round(2 * Math.sin(this.elapsed * 84))
    const tilt = reaction === 'brick' ? -actor.face * jump * 0.0028 : 0
    if (!foe && !run.weapon && !run.jumpTime && run.specialFlash) {
      const t = 1 - run.specialFlash / combatTime.specialFlash
      const lift = run.fighter.id === 'volt' ? 17 : run.fighter.id === 'fuse' ? 11 : 0
      jump = lift * Math.sin(Math.PI * t)
    }
    const crouchHeight = foe?.pickupTime ? [76, 60, 80][pose.frame - 8] : height
    const top = Math.round(y - crouchHeight - jump)
    const bob =
      !foe || foe.weapon || foe.pickupTime || foe.down > 0 || !originalFoe(foe.kind)
        ? 0
        : foe.walkDistance
          ? Math.abs(Math.sin((foe.walkDistance / enemies[foe.kind].speed) * 12)) * 2.6
          : Math.sin(this.elapsed * 4 + foe.id) * 0.75
    // Phaser mirrors around the frame center. Keep the fighter's ground anchor under the same world point.
    const originX = actor.face < 0 ? sprite.width - 92 : 92
    const windup = foe && !foe.weapon && originalFoe(foe.kind) && foe.windup > 0
    this.floor
      .fillStyle(0x0a0614, 0.55)
      .fillEllipse(
        x,
        y + 1,
        (recoil === 2 ? 112 : boss ? 94 : low ? 68 : 47) * (1 - jump / 170),
        boss ? 14 : 9,
      )
    sprite
      .setTexture(pose.texture, pose.frame)
      .setDisplayOrigin(originX, 142)
      .setFlipX(actor.face < 0)
      .setDepth(y + 10)
      .setScale(scale * (windup ? 1.04 : 1), scale * (windup ? 0.95 : 1))
      .setPosition(x, Math.round(y - jump - bob))
      .setRotation(windup ? -0.09 * actor.face : tilt)
      .setAlpha(
        foe?.hp === 0
          ? Math.min(1, foe.down / 0.18)
          : !foe &&
              run.invincible > 0.05 &&
              !actor.hurt &&
              !run.specialFlash &&
              !this.reduced &&
              Math.sin(this.elapsed * 45) > 0.3
            ? 0.75
            : 1,
      )
    if (foe && !foe.down && foe.hp > 0 && foe.hp < foe.maxHp && !boss) {
      this.ink.fillStyle(0x201223).fillRect(x - 15, top - 5, 30, 3)
      this.ink.fillStyle(0xff8869).fillRect(x - 14, top - 4, Math.ceil((28 * foe.hp) / foe.maxHp), 1)
    }
    if (foe) {
      this.items.drawEnemyWeapon(foe, sprite)
      if (foe.reaction) this.specials[run.slot].drawTarget(foe, sprite, run)
    } else {
      const weapon = this.items.drawWeapon(run, sprite)
      this.specials[run.slot].draw(run, sprite, weapon)
      const markerHeight = run.crouchTime
        ? [80, 69, 58, 74][pose.frame - 4]
        : recoil
          ? [0, 69, 35, 74][recoil]
          : height
      const other = run.arena.players[1 - run.slot]?.player
      const offset = other && Math.abs(other.x - actor.x) < 26 ? (run.slot ? 11 : -11) : 0
      this.markers[run.slot].setPosition(
        clamp(x + offset, 10, VIEW_W - 10),
        Math.round(y - markerHeight - jump - 5),
      )
      if (other && run.slot && actor.kind === other.kind) sprite.setTint(0x99ebff)
      if (run.swingTime && run.attackStep === 3 && !this.reduced) {
        const t = (run.strikeProgress - STRIKE_CONTACT) / 0.4
        if (t >= 0 && t < 1) {
          const color = Phaser.Display.Color.HexStringToColor(run.fighter.color).color
          const side = actor.face
          // A short trail follows the glove up from the waist and tapers off at the top.
          this.ink.lineStyle(3, color, 0.85 * (1 - t))
          this.ink.beginPath().moveTo(x + side * 25, y - 48 - 26 * t)
          this.ink.lineTo(x + side * 44, y - 58 - 18 * t).lineTo(x + side * 49, y - 76 - 8 * t)
          this.ink.lineTo(x + side * 44, y - 90).strokePath()
          this.ink
            .lineStyle(1, 0xfff4c9, 1 - t)
            .lineBetween(x + side * 39, y - 63 - 13 * t, x + side * 46, y - 80)
        }
      }
    }
  }

  private weather(run: Combat) {
    if (this.reduced || run.district.art === 'mainframe') return
    this.ink.lineStyle(1, 0xafc5fa, 0.18)
    for (let i = 0; i < 18; i++) {
      const x = (((i * 97 - run.camera * 0.32 - this.elapsed * 44) % VIEW_W) + VIEW_W) % VIEW_W
      const y = ((i * 83 + this.elapsed * 172) % this.scale.height) + this.cameras.main.scrollY
      this.ink.lineBetween(x, y, x - 2, y + 6)
    }
  }

  private effect(e: Effect, run: Combat, targets: number) {
    if (e.type === 'smash' || e.type === 'pickup' || e.type === 'worn') {
      this.items.effect(e, run)
      return
    }
    if (e.type === 'backup') {
      this.backupSign.setText(messages[cabinet.read().language].backup.toUpperCase()).setAlpha(1)
      this.tweens.add({ targets: this.backupSign, alpha: 0, delay: 850, duration: 220 })
      return
    }
    if (e.type === 'wave' || e.type === 'win' || e.type === 'lose') return
    const h = run.players[e.slot ?? 0]
    const screenPan = (2 * (e.x - run.camera)) / VIEW_W - 1
    if (e.type === 'special') {
      this.specials[h.slot].start(e, h)
      audio.effect(h.fighter.id, screenPan)
      return
    }
    const cue = e.type === 'hit' ? e.impact : e.type === 'pickupEnemy' ? 'pickup' : e.type
    if (cue !== 'special') audio.effect(cue, screenPan)
    audio.voice(e, h.fighter.id, screenPan, targets)
    const fall = e.type === 'fall' && e.player
    const hurt = e.type === 'hurt'
    if (e.type !== 'hit' && !hurt && !fall && e.type !== 'slam') return
    const big = e.type === 'slam'
    if (!this.reduced) {
      if (hurt) {
        this.cameras.main.shake(h.knockedDown ? 135 : 85, h.knockedDown ? 0.009 : 0.006, true)
      } else if (fall || big) this.cameras.main.shake(fall ? 95 : 120, 0.004)
    }
    const x = e.x - run.camera + (hurt ? e.face * 9 : 0),
      y = e.y - (fall ? 2 : big ? 26 : hurt ? 59 : 0)
    const colors = fall
      ? [0xb49982, 0xffeacb, 0x927f8a]
      : hurt
        ? [0xff405b, 0xfff4c9, 0xff8d40]
        : big
          ? [0x6ff9ca, 0xfff1c6, 0xffc665]
          : cue === 'special'
            ? [0xffffff, Phaser.Display.Color.HexStringToColor(h.fighter.color).color, 0xfff1c6]
            : [0xffe9b4, 0xff8d40, 0xe64254]
    for (let i = 0; i < (this.reduced ? 4 : big ? 18 : 10); i++) {
      const angle = i * 2.399 + this.elapsed,
        dist = (fall ? 49 : big ? 45 : hurt ? 31 : 21) + (i % 4) * 6
      const spark = this.add
        .rectangle(x, y, hurt ? 13 : i % 3 ? 5 : 9, i % 3 ? 3 : 4, colors[i % 3])
        .setDepth(520)
        .setRotation(fall ? 0 : angle)
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * dist - (hurt ? 13 * e.face : 0),
        y: y + (fall ? -Math.abs(Math.sin(angle)) * 13 : Math.sin(angle) * dist * 0.7),
        alpha: 0,
        scale: 0.35,
        duration: big ? 310 : 175,
        onComplete: () => spark.destroy(),
      })
    }
  }
}
