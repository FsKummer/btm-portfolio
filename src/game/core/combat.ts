import { districts, districtStarts, enemies, fighters, isBoss, strideLength } from '../data/cabinet.ts'
import type { ActorKind, FighterId, Foe } from '../data/cabinet.ts'

export const VIEW_W = 640
export const VIEW_H = 320
export const LANE_TOP = 218
export const LANE_BOTTOM = 302
const LANE_Y_SCALE = 0.75
const ENTRY_X = 78
const CAMERA_ANCHOR = 220
const DISTRICT_FADE = 0.28
const DISTRICT_HOLD = 0.20
const CROSSING_TIME = 2 * DISTRICT_FADE + DISTRICT_HOLD
export const RUN_SECONDS = 7 * 60
export const SPECIAL_RECHARGE = 4.5
export const combatTime = {
  jump: 0.82,
  takeoff: 0.075,
  landing: 0.1,
  kickChamber: 0.07,
  strike: 0.27,
  strikeContact: 0.11,
  specialFlash: 0.36,
  playerHurt: 0.26,
  enemyWindup: 0.45,
  enemyStrike: 0.26,
  enemyHurt: 0.16,
  knockdown: 0.58,
  getUp: 1.03,
  bossGetUp: 0.71,
  chargeWindup: 0.68,
  foremanSlam: 0.91,
} as const
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
export const getUpTime = (kind: Foe) => (isBoss(kind) ? combatTime.bossGetUp : combatTime.getUp)
// Toe position in each extended kick, measured from the ground anchor at arena scale.
const kickBoot = { fuse: [66, 53], volt: [63, 53], brick: [73, 45], roxy: [74, 40] } as const

export type Controls = { x: number; y: number; strike: boolean; jump: boolean; special: boolean }
type Impact = 'punch' | 'heavy' | 'kick'
type Cue =
  | 'swing'
  | 'enemySwing'
  | 'hurt'
  | 'ko'
  | 'special'
  | 'jump'
  | 'land'
  | 'step'
  | 'fall'
  | 'slam'
  | 'wave'
  | 'backup'
  | 'win'
  | 'lose'
export type Effect = ({ type: 'hit'; impact: Impact } | { type: Cue }) & {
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
export function isCharge(foe: Enemy) {
  return (foe.kind === 'marcos' && !foe.sweep) || (foe.kind === 'switch' && foe.turns % 2 === 1)
}
export function windupTime(foe: Enemy) {
  if (foe.sweep) return foe.kind === 'marcos' ? combatTime.foremanSlam : 0.96
  if (isCharge(foe)) return combatTime.chargeWindup
  return foe.kind === 'captain' ? 0.54 : combatTime.enemyWindup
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
  // Negative until Strike is pressed in this jump. Each foe can meet the boot once.
  kickAge = -1
  private kickContact = -1
  private kicked = new Set<number>()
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
  private backup: Foe[] | undefined
  private checkpoint = { score: 0, remaining: RUN_SECONDS }
  private crossingTime = 0

  constructor(id: FighterId) {
    this.fighter = fighters.find((f) => f.id === id) ?? fighters[0]
    this.player = {
      id: 0,
      kind: id,
      x: ENTRY_X,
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
  get crossing() {
    return this.crossingTime > 0
  }
  get districtFade() {
    return Math.min(1, this.crossingTime / DISTRICT_FADE, (CROSSING_TIME - this.crossingTime) / DISTRICT_FADE)
  }
  get jumpHeight() {
    const flight = clamp(
      (combatTime.jump - this.jumpTime - combatTime.takeoff) /
        (combatTime.jump - combatTime.takeoff - combatTime.landing),
      0,
      1,
    )
    return 68 * 4 * flight * (1 - flight)
  }
  get boss() {
    return this.foes.find((f) => isBoss(f.kind) && f.hp > 0)
  }
  get retractingKick() {
    return (
      this.kickAge > 0.13 &&
      this.kickAge - this.kickContact > 0.065 &&
      this.jumpTime < combatTime.landing + (this.kicked.size ? 0.055 : 0.022)
    )
  }

  private emit(type: Cue, a: Actor = this.player) {
    this.effects.push({ type, x: a.x, y: a.y, face: a.face })
  }

  drainEffects() {
    return this.effects.splice(0)
  }

  step(seconds: number, input: Controls) {
    if (this.outcome !== 'playing' || seconds <= 0) return
    const dt = Math.min(seconds, 0.05)
    if (this.crossing) {
      const before = this.crossingTime
      this.crossingTime = Math.max(0, before - dt)
      if (before > CROSSING_TIME / 2 && this.crossingTime <= CROSSING_TIME / 2) {
        this.stage++
        this.camera = districtStarts[this.stage]
        this.player.x = this.camera + ENTRY_X
        this.checkpoint = { score: this.score, remaining: this.remaining }
        this.startDistrict()
      }
      this.lastJump = input.jump
      this.lastSpecial = input.special
      return
    }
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
    const lastJumpTime = this.jumpTime
    this.jumpTime = Math.max(0, this.jumpTime - dt)
    if (lastJumpTime > combatTime.landing && this.jumpTime <= combatTime.landing) this.emit('land')
    this.invincible = Math.max(0, this.invincible - dt)
    this.recovery = Math.max(0, this.recovery - dt)
    this.player.hurt = Math.max(0, this.player.hurt - dt)
    this.swingTime = Math.max(0, this.swingTime - dt)

    if (input.jump && !this.lastJump && !this.jumpTime) {
      this.jumpTime = combatTime.jump
      this.swingTime = 0
      this.pendingStrike = false
      this.kickAge = -1
      this.kickContact = -1
      this.kicked.clear()
      this.emit('jump')
    }
    if (input.special && !this.lastSpecial && !this.specialTime) this.special()
    this.lastJump = input.jump
    this.lastSpecial = input.special

    const length = Math.max(1, Math.hypot(input.x, input.y))
    const pace = this.fighter.pace * (this.swingTime > 0 && !this.jumpTime ? 0.45 : 1)
    const left = this.gate ? this.camera + 16 : districtStarts[this.stage] + 14
    const right = this.gate ? this.camera + VIEW_W - 16 : districtStarts[this.stage] + this.district.width - 14
    const nextX = clamp(this.player.x + (input.x / length) * pace * dt, left, right)
    const nextY = clamp(this.player.y + (input.y / length) * pace * LANE_Y_SCALE * dt, LANE_TOP, LANE_BOTTOM)
    // Undo the lane's vertical foreshortening to measure travel along the ground.
    const travelX = nextX - this.player.x
    const distance = Math.hypot(travelX, (nextY - this.player.y) / LANE_Y_SCALE)
    const lastWalk = this.walkDistance
    this.walkDistance = distance > 0 && this.jumpTime === 0 ? this.walkDistance + distance : 0
    this.player.x = nextX
    this.player.y = nextY
    const footSpacing = strideLength[this.fighter.id] / 2
    if (Math.floor(this.walkDistance / footSpacing) > Math.floor(lastWalk / footSpacing)) this.emit('step')
    if (Math.abs(input.x) > 0.18 && !this.swingTime && this.kickAge < 0) this.player.face = Math.sign(input.x)
    if (this.jumpTime > combatTime.landing) {
      if (input.strike && this.kickAge < 0) {
        if (Math.abs(input.x) < 0.2) this.faceNearest()
        // Allow a late press to connect before the soles hit the pavement.
        this.kickAge = this.jumpTime < combatTime.landing + combatTime.kickChamber ? combatTime.kickChamber : 0
        this.emit('swing')
      }
      if (this.kickAge >= 0 && this.jumpHeight > 0) {
        this.kickAge += dt
        if (this.kickAge >= combatTime.kickChamber && !this.retractingKick) this.airStrike()
      }
    } else if (this.kickAge >= 0) {
      this.kickAge = -1
      this.recovery = Math.max(this.recovery, 0.16)
    }
    if (input.strike && !this.jumpTime && !this.recovery) this.startStrike(Math.abs(input.x) < 0.2)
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
      if (this.backup) {
        this.emit('backup')
        this.spawnEnemies(this.backup, true)
        this.backup = undefined
        return
      }
      this.gate = false
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 7)
      if (this.stage === districts.length - 1 && this.wave === this.district.waves.length) {
        this.score += Math.ceil(this.remaining) * 5
        this.finish('won')
        return
      }
    }
    if (!this.gate) this.scrollStreet(travelX)
  }

  private scrollStreet(travelX: number) {
    const start = districtStarts[this.stage]
    const wave = this.district.waves[this.wave]
    const end = start + this.district.width - VIEW_W
    const lock = wave ? clamp(start + wave.at - CAMERA_ANCHOR, start, end) : end
    const target = clamp(this.player.x - CAMERA_ANCHOR, start, lock)
    // Clearing a fight cannot move the view. Catch up to the fighter only as they walk.
    const distance = target - this.camera
    const pan = travelX * (1 + 0.65 * Math.min(1, Math.abs(distance) / 100))
    this.camera += clamp(distance, Math.min(0, pan), Math.max(0, pan))
    if (wave && this.player.x >= start + wave.at && this.camera >= lock) {
      this.gate = true
      this.wave++
      this.backup = wave.backup
      this.emit('wave')
      this.spawnEnemies(wave.foes)
    } else if (
      !wave && this.stage < districts.length - 1 &&
      travelX > 0 && this.player.x >= start + this.district.width - 32
    ) {
      this.crossingTime = CROSSING_TIME
    }
  }

  private faceNearest() {
    const targets = this.foes.filter((f) => f.hp > 0 && !f.down && Math.abs(f.y - this.player.y) < 43)
    const nearest = targets.sort((a, b) => Math.abs(a.x - this.player.x) - Math.abs(b.x - this.player.x))[0]
    if (nearest && Math.abs(nearest.x - this.player.x) < 116)
      this.player.face = Math.sign(nearest.x - this.player.x) || this.player.face
  }

  private startStrike(autoFace: boolean) {
    if (autoFace) this.faceNearest()
    this.attackStep = (this.attackStep % 3) + 1
    this.swingTime = combatTime.strike
    this.recovery = this.fighter.strikeRecovery + (this.attackStep === 3 ? 0.12 : 0)
    this.pendingStrike = true
    this.emit('swing')
  }

  private strike() {
    const heavy = this.attackStep === 3
    for (const foe of this.foes) {
      const reach = (foe.x - this.player.x) * this.player.face
      if (
        foe.hp > 0 &&
        !foe.down &&
        reach >= -13 &&
        reach < (heavy ? 88 : 73) &&
        Math.abs(foe.y - this.player.y) < 34
      ) {
        this.damage(foe, this.fighter.damage * (heavy ? 1.5 : 1), heavy ? 18 : 6, heavy ? 'heavy' : 'punch')
      }
    }
  }

  private airStrike() {
    const [toe, rise] = kickBoot[this.fighter.id]
    const bootHeight = this.jumpHeight + rise
    for (const foe of this.foes) {
      const forward = (foe.x - this.player.x) * this.player.face
      const targetHeight =
        foe.kind === 'mite' ? 63 : foe.kind === 'captain' ? 145 : foe.kind === 'marcos' ? 117 : 90
      if (
        foe.hp <= 0 ||
        foe.down ||
        this.kicked.has(foe.id) ||
        bootHeight > targetHeight + 8 ||
        forward < -10 ||
        forward > toe + (isBoss(foe.kind) ? 32 : 22) ||
        Math.abs(foe.y - this.player.y) > 34
      )
        continue
      this.kicked.add(foe.id)
      this.kickContact = this.kickAge
      this.damage(foe, this.fighter.damage * 1.75, 32, 'kick')
      foe.windup = foe.action = foe.lunge = foe.walkDistance = 0
      foe.sweep = false
      if (foe.hp > 0) {
        foe.down = getUpTime(foe.kind)
        foe.cooldown = Math.max(foe.cooldown, 0.32)
      }
    }
  }

  private special() {
    this.specialTime = SPECIAL_RECHARGE
    this.specialFlash = combatTime.specialFlash
    this.invincible = 0.55
    this.emit('special')
    for (const foe of this.foes) {
      if (
        foe.hp > 0 &&
        !foe.down &&
        Math.abs(foe.x - this.player.x) < 142 &&
        Math.abs(foe.y - this.player.y) < 67
      ) {
        this.damage(foe, this.fighter.damage * 2.5, 30, 'heavy')
      }
    }
  }

  private damage(foe: Enemy, amount: number, push: number, impact: Impact) {
    foe.hp = Math.max(0, foe.hp - Math.round(amount))
    foe.hurt = combatTime.enemyHurt
    foe.x = clamp(
      foe.x + (Math.sign(foe.x - this.player.x) || this.player.face) * push * (isBoss(foe.kind) ? 0.42 : 1),
      this.camera + 15,
      this.camera + VIEW_W - 15,
    )
    if (!isBoss(foe.kind)) {
      foe.windup = foe.lunge = 0
      foe.cooldown = Math.max(foe.cooldown, 0.24)
    }
    this.combo = this.comboTime > 0 ? this.combo + 1 : 1
    this.comboTime = 1.7
    this.score += 10 * Math.min(5, this.combo)
    this.effects.push({ type: 'hit', impact, x: foe.x, y: foe.y, face: foe.face })
    if (foe.hp === 0) {
      foe.windup = foe.action = foe.lunge = 0
      foe.sweep = false
      foe.down = combatTime.knockdown
      this.score += enemies[foe.kind].points
      this.emit('ko', foe)
    }
  }

  private spawnEnemies(kinds: Foe[], flanking = false) {
    kinds.forEach((kind, i) => {
      const left = flanking ? i === 0 : i % 3 === 2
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

  private enemyHit(foe: Enemy, reach: number, lane: number) {
    const dx = this.player.x - foe.x
    if (
      Math.abs(dx) >= reach ||
      Math.abs(this.player.y - foe.y) >= lane ||
      (!foe.sweep && dx * foe.face <= -15) ||
      this.jumpHeight >= 18 ||
      this.invincible > 0
    )
      return
    this.player.hp = Math.max(0, this.player.hp - enemies[foe.kind].damage - (foe.sweep ? 4 : 0))
    this.player.hurt = combatTime.playerHurt
    this.invincible = 0.68
    this.combo = this.comboTime = 0
    this.emit('hurt')
    if (!this.player.hp) this.finish('lost', 'Fighter down')
  }

  private updateEnemy(foe: Enemy, dt: number) {
    if (foe.down > 0 || foe.hp <= 0) {
      const groundContact = 0.6 * (foe.hp > 0 ? getUpTime(foe.kind) : combatTime.knockdown)
      const lastDown = foe.down
      foe.down = Math.max(0, foe.down - dt)
      if (lastDown > groundContact && foe.down <= groundContact) this.emit('fall', foe)
      return
    }
    foe.hurt = Math.max(0, foe.hurt - dt)
    foe.action = Math.max(0, foe.action - dt)
    foe.cooldown = Math.max(0, foe.cooldown - dt)
    const boss = isBoss(foe.kind)
    const captain = foe.kind === 'captain'
    const enraged = captain && foe.hp <= foe.maxHp / 2
    const dx = this.player.x - foe.x
    const dy = this.player.y - foe.y
    if (foe.lunge > 0) {
      foe.lunge = Math.max(0, foe.lunge - dt)
      foe.x = clamp(foe.x + foe.face * (captain ? 200 : 295) * dt, this.camera + 16, this.camera + VIEW_W - 16)
      if (!captain) this.enemyHit(foe, 54, 24)
      return
    }
    if (foe.windup > 0) {
      foe.windup = Math.max(0, foe.windup - dt)
      if (foe.windup === 0) {
        foe.action = combatTime.enemyStrike
        if (!foe.sweep) this.emit('enemySwing', foe)
        if (isCharge(foe)) {
          foe.lunge = foe.kind === 'marcos' ? 0.42 : 0.27
        } else {
          if (foe.sweep) this.emit('slam', foe)
          else if (captain) foe.lunge = 0.18
          this.enemyHit(foe, foe.sweep ? 138 : boss || foe.kind === 'rebel' ? 93 : 66, foe.sweep ? 64 : 32)
        }
        foe.cooldown = (boss ? (enraged ? 0.58 : 0.9) : 1.12) + (foe.id % 3) * 0.09
      }
      return
    }
    if (foe.hurt > 0.06 || foe.action > 0) return
    foe.face = Math.sign(dx) || foe.face
    const range = boss ? 64 : foe.kind === 'rebel' ? 58 : 40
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
    const nextRush = (foe.kind === 'marcos' || foe.kind === 'switch') && foe.turns % 2 === 0
    if (foe.cooldown === 0 && Math.abs(dx) < (nextRush ? 145 : range + 8) && Math.abs(dy) < (nextRush ? 22 : 33)) {
      foe.turns++
      foe.sweep = foe.kind === 'marcos' ? foe.turns % 2 === 0 : captain && foe.turns % (enraged ? 2 : 3) === 0
      foe.windup = windupTime(foe)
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
    this.camera = districtStarts[this.stage]
    Object.assign(this.player, { x: this.camera + ENTRY_X, y: 265, face: 1, hurt: 0 })
    this.swingTime = this.recovery = this.jumpTime = this.specialFlash = this.invincible = 0
    this.gate = this.pendingStrike = this.lastJump = this.lastSpecial = false
    this.backup = undefined
    this.crossingTime = 0
    this.kickAge = -1
    this.kickContact = -1
    this.kicked.clear()
    this.attackStep = 0
    this.walkDistance = 0
    this.foes = []
    this.startDistrict()
  }

  private startDistrict() {
    this.wave = this.combo = this.comboTime = this.specialTime = 0
    this.player.hp = this.player.maxHp
    this.noticeTime = 2.4
  }

  private finish(outcome: 'won' | 'lost', reason = '') {
    this.outcome = outcome
    this.reason = reason
    this.emit(outcome === 'won' ? 'win' : 'lose')
  }
}
