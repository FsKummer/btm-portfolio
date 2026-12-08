import { districts, enemies, fighters } from '../data/cabinet.ts'
import type { ActorKind, FighterId, Foe } from '../data/cabinet.ts'

export const VIEW_W = 640
export const VIEW_H = 320
export const LANE_TOP = 218
export const LANE_BOTTOM = 302
const LANE_Y_SCALE = 0.75
export const RUN_SECONDS = 300
export const SPECIAL_RECHARGE = 4.5
export const combatTime = {
  jump: 0.62,
  strike: 0.27,
  strikeContact: 0.11,
  specialFlash: 0.36,
  playerHurt: 0.26,
  enemyWindup: 0.45,
  enemyStrike: 0.26,
  enemyHurt: 0.16,
  knockdown: 0.46,
} as const
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

export type Controls = { x: number; y: number; strike: boolean; jump: boolean; special: boolean }
export type Effect = {
  type: 'swing' | 'hit' | 'hurt' | 'ko' | 'special' | 'jump' | 'slam' | 'wave' | 'stage' | 'win' | 'lose'
  x: number
  y: number
  face: number
}
export type Actor = {
  id: number
  kind: ActorKind
  x: number
  y: number
  face: number
  hp: number
  maxHp: number
  hurt: number
  action: number
}
export type Enemy = Actor & {
  kind: Foe
  walkDistance: number
  windup: number
  cooldown: number
  sweep: boolean
  turns: number
  down: number
  lunge: number
}
export type Outcome = 'playing' | 'won' | 'lost'
export const neutral: Controls = { x: 0, y: 0, strike: false, jump: false, special: false }

export class Combat {
  readonly fighter: (typeof fighters)[number]
  readonly player: Actor
  foes: Enemy[] = []
  effects: Effect[] = []
  stage = 0
  wave = 0
  score = 0
  remaining = RUN_SECONDS
  outcome: Outcome = 'playing'
  reason = ''
  camera = 0
  walkDistance = 0
  gate = false
  combo = 0
  comboTime = 0
  jumpTime = 0
  specialTime = 0
  specialFlash = 0
  invincible = 0
  swingTime = 0
  attackStep = 0
  noticeTime = 2.4
  private nextId = 1
  private recovery = 0
  private lastJump = false
  private lastSpecial = false
  private pendingStrike = false
  private checkpoint = { score: 0, remaining: RUN_SECONDS }

  constructor(id: FighterId) {
    this.fighter = fighters.find((f) => f.id === id) ?? fighters[0]
    this.player = {
      id: 0,
      kind: id,
      x: 78,
      y: 265,
      face: 1,
      hp: this.fighter.hp,
      maxHp: this.fighter.hp,
      hurt: 0,
      action: 0,
    }
  }

  get district() {
    return districts[this.stage]
  }
  get jumpHeight() {
    return 58 * Math.sin((Math.PI * this.jumpTime) / combatTime.jump)
  }
  get boss() {
    return this.foes.find((f) => f.kind === 'captain' && f.hp > 0)
  }

  private emit(type: Effect['type'], a: Actor = this.player) {
    this.effects.push({ type, x: a.x, y: a.y, face: a.face })
  }

  drainEffects() {
    return this.effects.splice(0)
  }

  step(seconds: number, input: Controls) {
    if (this.outcome !== 'playing' || seconds <= 0) return
    const dt = Math.min(seconds, 0.05)
    this.remaining = Math.max(0, this.remaining - dt)
    if (this.remaining <= 0) {
      this.finish('lost', 'Time ran out')
      return
    }
    this.comboTime = Math.max(0, this.comboTime - dt)
    if (!this.comboTime) this.combo = 0
    this.noticeTime = Math.max(0, this.noticeTime - dt)
    this.specialTime = Math.max(0, this.specialTime - dt)
    this.specialFlash = Math.max(0, this.specialFlash - dt)
    this.jumpTime = Math.max(0, this.jumpTime - dt)
    this.invincible = Math.max(0, this.invincible - dt)
    this.recovery = Math.max(0, this.recovery - dt)
    this.player.hurt = Math.max(0, this.player.hurt - dt)
    this.swingTime = Math.max(0, this.swingTime - dt)

    if (input.jump && !this.lastJump && !this.jumpTime) {
      this.jumpTime = combatTime.jump
      this.emit('jump')
    }
    if (input.special && !this.lastSpecial && !this.specialTime) this.special()
    this.lastJump = input.jump
    this.lastSpecial = input.special

    const length = Math.max(1, Math.hypot(input.x, input.y))
    const pace = this.fighter.pace * (this.swingTime > 0 && !this.jumpTime ? 0.45 : 1)
    const left = this.gate ? this.camera + 16 : 14
    const right = this.gate ? this.camera + VIEW_W - 16 : this.district.width - 14
    const nextX = clamp(this.player.x + (input.x / length) * pace * dt, left, right)
    const nextY = clamp(this.player.y + (input.y / length) * pace * LANE_Y_SCALE * dt, LANE_TOP, LANE_BOTTOM)
    // Undo the lane's vertical foreshortening to measure travel along the ground.
    const distance = Math.hypot(nextX - this.player.x, (nextY - this.player.y) / LANE_Y_SCALE)
    this.walkDistance = distance > 0 && this.jumpTime === 0 ? this.walkDistance + distance : 0
    this.player.x = nextX
    this.player.y = nextY
    if (Math.abs(input.x) > 0.18 && !this.swingTime) this.player.face = Math.sign(input.x)
    if (input.strike && !this.recovery) this.startStrike(Math.abs(input.x) < 0.2)
    if (this.pendingStrike && this.swingTime < combatTime.strike - combatTime.strikeContact) {
      this.pendingStrike = false
      this.strike()
    }

    for (const foe of this.foes) {
      this.updateEnemy(foe, dt)
      if (this.outcome !== 'playing') return
    }
    this.foes = this.foes.filter((f) => f.hp > 0 || f.down > 0)
    if (this.gate && this.foes.length === 0) {
      this.gate = false
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 7)
      if (this.stage === districts.length - 1 && this.wave === this.district.waves.length) {
        this.score += Math.ceil(this.remaining) * 5
        this.finish('won')
        return
      }
    }
    if (!this.gate) {
      this.camera = clamp(this.player.x - 220, 0, this.district.width - VIEW_W)
      const wave = this.district.waves[this.wave]
      if (wave && this.player.x >= wave.at) this.spawnWave(wave.foes)
      else if (!wave && this.player.x >= this.district.width - 40 && this.stage < districts.length - 1) {
        this.stage++
        this.checkpoint = { score: this.score, remaining: this.remaining }
        this.resetDistrict()
      }
    }
  }

  private startStrike(autoFace: boolean) {
    if (autoFace) {
      const targets = this.foes.filter((f) => f.hp > 0 && Math.abs(f.y - this.player.y) < 43)
      const nearest = targets.sort((a, b) => Math.abs(a.x - this.player.x) - Math.abs(b.x - this.player.x))[0]
      if (nearest && Math.abs(nearest.x - this.player.x) < 116)
        this.player.face = Math.sign(nearest.x - this.player.x) || this.player.face
    }
    this.attackStep = (this.attackStep % 3) + 1
    this.swingTime = combatTime.strike
    this.recovery = this.fighter.strikeRecovery + (this.attackStep === 3 ? 0.12 : 0)
    this.pendingStrike = true
    this.emit('swing')
  }

  private strike() {
    const heavy = this.attackStep === 3 || this.jumpTime > 0
    for (const foe of this.foes) {
      const reach = (foe.x - this.player.x) * this.player.face
      if (foe.hp > 0 && reach >= -13 && reach < (heavy ? 88 : 73) && Math.abs(foe.y - this.player.y) < 34) {
        this.damage(foe, this.fighter.damage * (heavy ? 1.5 : 1), heavy ? 18 : 6)
      }
    }
  }

  private special() {
    this.specialTime = SPECIAL_RECHARGE
    this.specialFlash = combatTime.specialFlash
    this.invincible = 0.55
    this.emit('special')
    for (const foe of this.foes) {
      if (foe.hp > 0 && Math.abs(foe.x - this.player.x) < 142 && Math.abs(foe.y - this.player.y) < 67) {
        this.damage(foe, this.fighter.damage * 2.5, 30)
      }
    }
  }

  private damage(foe: Enemy, amount: number, push: number) {
    foe.hp = Math.max(0, foe.hp - Math.round(amount))
    foe.hurt = combatTime.enemyHurt
    foe.x = clamp(
      foe.x + (Math.sign(foe.x - this.player.x) || 1) * push * (foe.kind === 'captain' ? 0.3 : 1),
      this.camera + 15,
      this.camera + VIEW_W - 15,
    )
    if (foe.kind !== 'captain') {
      foe.windup = 0
      foe.cooldown = Math.max(foe.cooldown, 0.24)
    }
    this.combo = this.comboTime > 0 ? this.combo + 1 : 1
    this.comboTime = 1.7
    this.score += 10 * Math.min(5, this.combo)
    this.emit('hit', foe)
    if (foe.hp === 0) {
      foe.down = combatTime.knockdown
      this.score += enemies[foe.kind].points
      this.emit('ko', foe)
    }
  }

  private spawnWave(kinds: Foe[]) {
    this.gate = true
    this.wave++
    this.emit('wave')
    kinds.forEach((kind, i) => {
      const left = i % 3 === 2
      const x = this.camera + (left ? 30 : VIEW_W - 42 - i * 39)
      const y = LANE_TOP + 16 + ((i * 31 + this.wave * 13) % 63)
      const hp = enemies[kind].hp
      this.foes.push({
        id: this.nextId++,
        kind,
        x,
        y,
        face: left ? 1 : -1,
        hp,
        maxHp: hp,
        walkDistance: 0,
        hurt: 0,
        action: 0,
        windup: 0,
        cooldown: 0.7 + i * 0.22,
        turns: 0,
        sweep: false,
        down: 0,
        lunge: 0,
      })
    })
  }

  private updateEnemy(foe: Enemy, dt: number) {
    if (foe.hp <= 0) {
      foe.down -= dt
      return
    }
    foe.hurt = Math.max(0, foe.hurt - dt)
    foe.action = Math.max(0, foe.action - dt)
    foe.cooldown = Math.max(0, foe.cooldown - dt)
    const boss = foe.kind === 'captain'
    const enraged = boss && foe.hp <= foe.maxHp / 2
    const dx = this.player.x - foe.x
    const dy = this.player.y - foe.y
    if (foe.lunge > 0) {
      foe.lunge -= dt
      foe.x = clamp(foe.x + foe.face * 200 * dt, this.camera + 16, this.camera + VIEW_W - 16)
    }
    if (foe.windup > 0) {
      foe.windup = Math.max(0, foe.windup - dt)
      if (foe.windup === 0) {
        foe.action = combatTime.enemyStrike
        if (foe.sweep) this.emit('slam', foe)
        else if (boss) foe.lunge = 0.18
        if (
          Math.abs(dx) < (foe.sweep ? 138 : boss ? 93 : 66) &&
          Math.abs(dy) < (foe.sweep ? 64 : 32) &&
          (foe.sweep || dx * foe.face > -15) &&
          this.jumpHeight < 18 &&
          this.invincible === 0
        ) {
          this.player.hp = Math.max(0, this.player.hp - enemies[foe.kind].damage - (foe.sweep ? 4 : 0))
          this.player.hurt = combatTime.playerHurt
          this.invincible = 0.68
          this.combo = this.comboTime = 0
          this.emit('hurt')
          if (!this.player.hp) this.finish('lost', 'Fighter down')
        }
        foe.cooldown = (boss ? (enraged ? 0.58 : 0.9) : 1.12) + (foe.id % 3) * 0.09
      }
      return
    }
    if (foe.hurt > 0.06 || foe.action > 0) return
    foe.face = Math.sign(dx) || foe.face
    const range = boss ? 64 : 40
    const speed = enemies[foe.kind].speed * (enraged ? 1.3 : 1)
    const spread = ((foe.id % 3) - 1) * 9
    if (Math.abs(dx) > range || Math.abs(dy - spread) > 9) {
      const mx = Math.abs(dx) > range ? Math.sign(dx) : 0
      const my = Math.abs(dy - spread) > 9 ? Math.sign(dy - spread) : 0
      const stepX = mx * speed * dt
      const nextY = clamp(foe.y + my * speed * 0.68 * dt, LANE_TOP, LANE_BOTTOM)
      const distance = Math.hypot(stepX, (nextY - foe.y) / 0.68)
      foe.walkDistance = distance ? foe.walkDistance + distance : 0
      foe.x += stepX
      foe.y = nextY
    } else foe.walkDistance = 0
    if (foe.cooldown === 0 && Math.abs(dx) < range + 8 && Math.abs(dy) < 33) {
      foe.turns++
      foe.sweep = boss && foe.turns % (enraged ? 2 : 3) === 0
      foe.windup = foe.sweep ? 0.96 : boss ? 0.54 : combatTime.enemyWindup
      foe.walkDistance = 0
    }
  }

  retry() {
    if (this.outcome !== 'lost') return
    this.outcome = 'playing'
    if (this.remaining <= 0) {
      this.stage = 0
      this.checkpoint = { score: 0, remaining: RUN_SECONDS }
    }
    this.score = this.checkpoint.score
    this.remaining = this.checkpoint.remaining
    this.resetDistrict()
  }

  private resetDistrict() {
    this.wave =
      this.camera =
      this.swingTime =
      this.recovery =
      this.jumpTime =
      this.combo =
      this.comboTime =
      this.specialTime =
      this.specialFlash =
      this.invincible =
        0
    this.gate = this.pendingStrike = this.lastJump = this.lastSpecial = false
    this.walkDistance = 0
    this.foes = []
    Object.assign(this.player, { x: 78, y: 265, face: 1, hp: this.player.maxHp, hurt: 0 })
    this.noticeTime = 2.4
    this.emit('stage')
  }

  private finish(outcome: 'won' | 'lost', reason = '') {
    this.outcome = outcome
    this.reason = reason
    this.emit(outcome === 'won' ? 'win' : 'lose')
  }
}
