import { districtStarts, enemies, fighters, isBoss, strideLength } from '../data/cabinet.ts'
import type { ActorKind, FighterId, Foe } from '../data/cabinet.ts'
import { campaignFor, rules } from '../data/difficulty.ts'
import type { Difficulty } from '../data/difficulty.ts'
import { canWield, crewWeapons, foods, isWeapon, streetItems, weapons } from '../data/items.ts'
import type { Container, Equipment, Pickup, StreetItem, ThrownWeapon, Weapon } from '../data/items.ts'

export const VIEW_W = 640
export const VIEW_H = 320
export const MAX_VIEW_HEIGHT = (VIEW_W * 3) / 4
export const LANE_TOP = 218
export const LANE_BOTTOM = 302
// Evaluate the same operations on every browser. Math.hypot implementations can
// round differently, which matters when replaying a whole fight from its inputs.
const magnitude = (x: number, y: number) => Math.sqrt(x * x + y * y)
const LANE_Y_SCALE = 0.82
const ENEMY_LANE_SCALE = 0.78
const ENTRY_X = 78
const CAMERA_ANCHOR = 220
const DISTRICT_FADE = 0.28
const DISTRICT_HOLD = 0.2
const CROSSING_TIME = 2 * DISTRICT_FADE + DISTRICT_HOLD
const DISTRICT_NOTICE = 1.5
const INPUT_BUFFER = 0.11
const STRIKE_LANE = 34
const FALL_DISTANCE = 68
const WEAPON_PICKUP_REACH = 28
const THROW_OFFSET = 60
const THROW_HEIGHT = 62
const THROW_LIFT = 55
const THROW_GRAVITY = 445
const THROW_LANE = 21

// Keep the first hit quick and put the extra time into the follow-through.
export const STRIKE_CONTACT = 0.26
export const RUN_SECONDS = 7 * 60
export const SPECIAL_RECHARGE = 4.5
export const combatTime = {
  jump: 0.82,
  takeoff: 0.075,
  landing: 0.1,
  kickChamber: 0.07,
  finisherExtra: 0.07,
  chainWindow: 0.65,
  crouch: 0.36,
  grab: 0.18,
  crouchRise: 0.25,
  throwRelease: 0.1,
  throwDuration: 0.25,
  specialFlash: 0.36,
  playerHurt: 0.16,
  playerDown: 0.76,
  fallContact: 0.29,
  rise: 0.19,
  enemyWindup: 0.45,
  captainWindup: 0.54,
  enemyStrike: 0.28,
  enemyHurt: 0.16,
  enemyGrab: 0.24,
  enemyPickup: 0.46,
  knockdown: 0.58,
  getUp: 1.03,
  bossGetUp: 0.71,
  chargeWindup: 0.68,
  pounce: 0.41,
  shotWindup: 0.72,
  foremanSlam: 0.91,
} as const
const PLAYER_DROP_DELAY = combatTime.playerDown + 0.32
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
export const getUpTime = (kind: Foe) => (isBoss(kind) ? combatTime.bossGetUp : combatTime.getUp)
// Toe position in each extended kick, measured from the ground anchor at arena scale.
const kickBoot = { fuse: [66, 53], volt: [63, 53], brick: [73, 45], roxy: [74, 40] } as const
const targetHeights: Partial<Record<Foe, number>> = { mite: 63, hound: 63, captain: 145, marcos: 117 }

export type Controls = {
  x: number
  y: number
  strike: boolean
  throw: boolean
  jump: boolean
  special: boolean
}
const comboImpacts = ['punch', 'cross', 'heavy'] as const
type Punch = (typeof comboImpacts)[number]
type Impact = Punch | 'kick' | 'special' | Weapon
type PlayerCue =
  | { type: 'fall'; player: boolean }
  | { type: 'swing'; punch?: Punch }
  | { type: 'hurt'; down: boolean }
type Cue =
  | 'enemySwing'
  | 'pickupEnemy'
  | Weapon
  | 'batDrop'
  | 'pipeDrop'
  | 'snarl'
  | 'zap'
  | 'ko'
  | 'special'
  | 'jump'
  | 'land'
  | 'step'
  | 'slam'
  | 'wave'
  | 'backup'
  | 'win'
  | 'lose'
export type Effect = (
  | PlayerCue
  | { type: 'hit'; impact: Impact; foe: Foe; knockout: boolean }
  | { type: 'smash'; kind: Container; broken: boolean }
  | { type: 'pickup'; item: Pickup; amount: number }
  | { type: 'worn'; kind: Weapon }
  | { type: Cue }
) & {
  slot?: number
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
  weapon?: Weapon
  weaponUses?: number
  pickupTarget?: StreetItem
  pickupTime: number
  walkDistance: number
  windup: number
  windupTotal: number
  cooldown: number
  sweep: boolean
  shot: false | 'bolt' | 'weapon'
  flank: number
  braced: boolean
  turns: number
  down: number
  reactedBy?: number
  reaction?: Exclude<FighterId, 'roxy'>
  launch?: { from: number; to: number; height: number }
  lunge: number
}

// Volt holds the target in the discharge. Brick lifts it when the pavement splits.
const reactions = {
  fuse: { hold: 0, flight: 0.32, height: 22, distance: 36 },
  volt: { hold: 0.17, flight: 0.22, height: 10, distance: 24 },
  brick: { hold: 0.075, flight: 0.42, height: 98, distance: 136 },
}
function fallDuration(foe: Enemy) {
  if (foe.hp) return getUpTime(foe.kind)
  return foe.reaction ? 0.75 : combatTime.knockdown
}

// The pose sequence reaches the ground at 40%. Keep contact, shadows and the landing sound in sync.
export function fallProgress(foe: Enemy) {
  const duration = fallDuration(foe)
  if (!foe.reaction) return 1 - foe.down / duration
  const { hold, flight } = reactions[foe.reaction]
  const age = duration - foe.down
  if (age < hold + flight) return (0.4 * Math.max(0, age - hold)) / flight
  return 0.4 + (0.6 * (age - hold - flight)) / (duration - hold - flight)
}
export function launchProgress(foe: Enemy) {
  return clamp(fallProgress(foe) / 0.4, 0, 1)
}
export type Bolt = { x: number; y: number; vx: number }
const BOLT_LANE = 18
const CHARGE_LANE = 24
const CHARGE_REACH = 54
const SLAM_RADIUS = { x: 138, y: 64 }
const rushes = {
  hound: { speed: 345, time: combatTime.pounce },
  marcos: { speed: 270, time: 0.46 },
  switch: { speed: 290, time: 0.315 },
}
function canCharge(kind: Foe) {
  return kind === 'marcos' || kind === 'switch' || kind === 'hound'
}
export function isCharge(foe: Enemy): foe is Enemy & { kind: keyof typeof rushes } {
  return (
    (foe.kind === 'marcos' && !foe.sweep) ||
    ((foe.kind === 'switch' || foe.kind === 'hound') && foe.turns % 2 === 1)
  )
}
function windupTime(foe: Enemy) {
  if (foe.weapon) return weapons[foe.weapon].windup + (foe.shot === 'weapon' ? 0.22 : 0)
  if (foe.shot) return combatTime.shotWindup
  if (foe.sweep) return foe.kind === 'marcos' ? combatTime.foremanSlam : 0.96
  if (isCharge(foe)) return foe.kind === 'hound' ? 0.58 : combatTime.chargeWindup
  return foe.kind === 'captain' ? combatTime.captainWindup : combatTime.enemyWindup
}
export type Outcome = 'playing' | 'won' | 'lost'
export const neutral: Controls = { x: 0, y: 0, strike: false, throw: false, jump: false, special: false }

// Every fighter owns their animation clocks, buffered inputs, inventory and hit reactions.
// The street, enemies, spawn gates, projectiles, score and clock belong to Combat.
export class Hero {
  readonly slot: number
  readonly fighter: (typeof fighters)[number]
  readonly player: Actor
  readonly arena: Combat
  weapon?: Equipment
  swingWeapon?: Weapon
  throwTime = 0
  crouchTime = 0
  pickupTarget?: StreetItem
  walkDistance = 0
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
  knockedDown = false
  private chainTime = 0
  hitStop = 0
  private consecutiveHits = 0
  private staggerWindow = 0
  attackGap = 0
  leadX = 0
  leadY = 0
  stationaryTime = 0
  private kickRecovery = 0
  private lastJump = false
  private lastSpecial = false
  private lastStrike = false
  private lastThrow = false
  private throwBuffer = 0
  private strikeBuffer = 0
  private jumpBuffer = 0
  private specialBuffer = 0
  private pendingStrike = false

  constructor(id: FighterId, arena: Combat, slot: number) {
    this.arena = arena
    this.slot = slot
    this.fighter = fighters.find((f) => f.id === id) ?? fighters[0]
    this.player = {
      id: slot === 0 ? 0 : -1,
      kind: id,
      x: ENTRY_X + 48 * slot,
      y: 265 - 34 * slot,
      face: 1,
      hp: this.fighter.hp,
      maxHp: this.fighter.hp,
      hurt: 0,
      action: 0,
    }
  }

  get remaining() {
    return this.arena.remaining
  }
  get camera() {
    return this.arena.camera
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
  get nearbyItem() {
    const p = this.player
    if (!p.hp || p.hurt || this.jumpTime || this.crouchTime || this.throwTime || this.arena.crossing) return
    let best: StreetItem | undefined
    let distance = Infinity
    for (const item of this.arena.items) {
      if (item.hp || item.x < this.camera || item.x > this.camera + VIEW_W) continue
      const dx = item.x - p.x,
        dy = item.y - p.y
      if (Math.abs(dx) > 36 || Math.abs(dy) > 23) continue
      if (isWeapon(item.content)) {
        if (
          this.weapon?.kind === item.content &&
          this.weapon.uses >= (item.uses ?? weapons[item.content].uses)
        )
          continue
      } else if (p.hp === p.maxHp) continue
      const d = dx * dx + dy * dy
      if (d < distance) {
        best = item
        distance = d
      }
    }
    return best
  }
  get strikeDuration() {
    if (this.swingWeapon) return this.fighter.strikeRecovery + weapons[this.swingWeapon].recovery
    return this.fighter.strikeRecovery + (this.attackStep === 3 ? combatTime.finisherExtra : 0)
  }
  get strikeProgress() {
    return 1 - this.swingTime / this.strikeDuration
  }
  get fallTime() {
    return this.knockedDown ? combatTime.playerDown - this.player.hurt : 0
  }
  get retractingKick() {
    return (
      this.kickAge > 0.13 &&
      this.kickAge - this.kickContact > 0.065 &&
      this.jumpTime < combatTime.landing + (this.kicked.size ? 0.055 : 0.022)
    )
  }

  private emit(cue: Cue | PlayerCue, a: Pick<Actor, 'x' | 'y' | 'face'> = this.player) {
    this.arena.emit(cue, a, this.slot)
  }

  remember(input: Controls) {
    this.lastJump = input.jump
    this.lastSpecial = input.special
    this.lastStrike = input.strike
    this.lastThrow = input.throw
  }

  buffer(dt: number, input: Controls) {
    if (!this.player.hp) return this.remember(input)
    // Read button edges even during impact freeze. A second tap queues just one follow-up.
    this.jumpBuffer = input.jump && !this.lastJump ? INPUT_BUFFER : Math.max(0, this.jumpBuffer - dt)
    this.specialBuffer =
      input.special && !this.lastSpecial ? INPUT_BUFFER : Math.max(0, this.specialBuffer - dt)
    // Accept a throw during the rise from a pickup or the recovery of a swing.
    this.throwBuffer =
      input.throw && !this.lastThrow && this.weapon
        ? combatTime.throwDuration
        : Math.max(0, this.throwBuffer - dt)
    this.lastThrow = input.throw
    if (input.strike && !this.lastStrike) {
      // A special can expose an item before its animation finishes.
      this.strikeBuffer =
        this.specialFlash && this.nearbyItem ? Math.max(INPUT_BUFFER, this.specialFlash + dt) : INPUT_BUFFER
    } else if (!this.swingTime) this.strikeBuffer = Math.max(0, this.strikeBuffer - dt)
    this.lastStrike = input.strike
    this.lastJump = input.jump
    this.lastSpecial = input.special
  }

  advance(dt: number, input: Controls) {
    // The burst still needs to fade if its owner gets knocked out.
    this.specialTime = Math.max(0, this.specialTime - dt)
    this.specialFlash = Math.max(0, this.specialFlash - dt)
    if (!this.player.hp) {
      if (this.player.hurt) this.recoil(dt)
      return 0
    }
    this.comboTime = Math.max(0, this.comboTime - dt)
    if (!this.comboTime) this.combo = 0
    const lastJumpTime = this.jumpTime
    this.jumpTime = Math.max(0, this.jumpTime - dt)
    if (lastJumpTime > combatTime.landing && this.jumpTime <= combatTime.landing) this.emit('land')
    this.invincible = Math.max(0, this.invincible - dt)
    this.kickRecovery = Math.max(0, this.kickRecovery - dt)
    this.attackGap = Math.max(0, this.attackGap - dt)
    this.staggerWindow = Math.max(0, this.staggerWindow - dt)
    this.chainTime = Math.max(0, this.chainTime - dt)
    this.swingTime = Math.max(0, this.swingTime - dt)
    if (!this.swingTime) this.swingWeapon = undefined

    if (this.player.hurt) this.recoil(dt)
    const oldY = this.player.y
    const travelX = this.player.hurt ? 0 : this.controlPlayer(dt, input)
    this.stationaryTime = travelX || this.player.y !== oldY || this.player.hurt ? 0 : this.stationaryTime + dt
    return travelX
  }

  reset(weapon?: Equipment) {
    this.weapon = weapon && { ...weapon }
    this.swingWeapon = undefined
    Object.assign(this.player, {
      x: this.camera + ENTRY_X + this.slot * 48,
      y: 265 - this.slot * 34,
      face: 1,
      hurt: 0,
      hp: this.player.maxHp,
    })
    this.swingTime = this.kickRecovery = this.jumpTime = this.specialFlash = this.invincible = 0
    this.hitStop = this.chainTime = this.staggerWindow = this.consecutiveHits = 0
    this.knockedDown = this.pendingStrike = false
    this.remember(neutral)
    this.jumpBuffer = this.strikeBuffer = this.specialBuffer = this.attackGap = 0
    this.crouchTime = 0
    this.pickupTarget = undefined
    this.kickAge = this.kickContact = -1
    this.kicked.clear()
    this.attackStep = this.walkDistance = this.leadX = this.leadY = 0
    this.stationaryTime = this.throwTime = this.throwBuffer = 0
    this.combo = this.comboTime = this.specialTime = 0
  }

  enterDistrict() {
    // Carry movement through the fade, including a jump through the exit.
    this.player.x = this.camera + ENTRY_X + 48 * this.slot
    this.player.hp = this.player.maxHp
    this.stationaryTime = this.throwTime = this.throwBuffer = 0
    this.combo = this.comboTime = this.specialTime = this.specialFlash = 0
  }

  clearWave() {
    if (!this.player.hp) {
      this.knockedDown = false
      this.player.hurt = 0
      this.player.hp = Math.ceil(this.player.maxHp * 0.35)
      this.invincible = 1.5
    } else this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.arena.tuning.heal)
  }

  private controlPlayer(dt: number, input: Controls) {
    if (this.crouchTime) {
      this.crouch(dt)
      return 0
    }
    if (
      this.throwTime ||
      (this.throwBuffer && this.weapon && !this.pendingStrike && !this.specialFlash && this.kickAge < 0)
    ) {
      this.throwWeapon(dt, input.x)
      return 0
    }
    if (this.jumpBuffer && !this.jumpTime) {
      this.jumpBuffer = 0
      this.jumpTime = combatTime.jump
      this.swingTime = 0
      this.swingWeapon = undefined
      this.chainTime = 0
      this.pendingStrike = false
      this.kickAge = -1
      this.kickContact = -1
      this.kicked.clear()
      this.emit('jump')
    }
    if (this.specialBuffer && !this.specialTime) {
      this.specialBuffer = 0
      this.special()
    }

    // A fresh press takes the indicated drop. Holding Strike through a
    // breaking crate keeps the combo going. Jump + Strike still kicks.
    if (this.strikeBuffer && !this.pendingStrike && !this.specialFlash) {
      const item = this.nearbyItem
      if (item) {
        this.pickupTarget = item
        this.player.face = Math.sign(item.x - this.player.x) || this.player.face
        this.strikeBuffer = this.walkDistance = this.leadX = this.leadY = 0
        this.swingTime = this.chainTime = 0
        this.swingWeapon = undefined
        this.crouch(dt)
        return 0
      }
    }

    const length = Math.max(1, magnitude(input.x, input.y))
    const pace = this.fighter.pace * (this.swingTime > 0 ? 0.76 : 1)
    const left = this.arena.gate ? this.camera + 16 : districtStarts[this.arena.stage] + 14
    const right = this.arena.gate
      ? this.camera + VIEW_W - 16
      : districtStarts[this.arena.stage] + this.arena.district.width - 14
    const nextX = clamp(this.player.x + (input.x / length) * pace * dt, left, right)
    const nextY = clamp(this.player.y + (input.y / length) * pace * LANE_Y_SCALE * dt, LANE_TOP, LANE_BOTTOM)
    // Undo the lane's vertical foreshortening to measure travel along the ground.
    const travelX = nextX - this.player.x
    this.leadX = clamp((travelX / dt) * this.arena.tuning.lead, -32, 32)
    this.leadY = clamp(((nextY - this.player.y) / dt) * this.arena.tuning.lead, -16, 16)
    const distance = magnitude(travelX, (nextY - this.player.y) / LANE_Y_SCALE)
    const lastWalk = this.walkDistance
    this.walkDistance = distance > 0 && this.jumpTime === 0 ? this.walkDistance + distance : 0
    this.player.x = nextX
    this.player.y = nextY
    const footSpacing = strideLength[this.fighter.id] / 2
    if (Math.floor(this.walkDistance / footSpacing) > Math.floor(lastWalk / footSpacing)) this.emit('step')
    if (Math.abs(input.x) > 0.18 && !this.swingTime && this.kickAge < 0) this.player.face = Math.sign(input.x)
    if (this.jumpTime > combatTime.landing) {
      if ((input.strike || this.strikeBuffer) && this.kickAge < 0) {
        this.strikeBuffer = 0
        if (Math.abs(input.x) < 0.2) this.faceNearest()
        // Allow a late press to connect before the soles hit the pavement.
        this.kickAge =
          this.jumpTime < combatTime.landing + combatTime.kickChamber ? combatTime.kickChamber : 0
        this.emit({ type: 'swing' })
      }
      if (this.kickAge >= 0 && this.jumpHeight > 0) {
        this.kickAge += dt
        if (this.kickAge >= combatTime.kickChamber && !this.retractingKick) this.airStrike()
      }
    } else if (this.kickAge >= 0) {
      this.kickAge = -1
      this.kickRecovery = 0.16
    }
    if (
      (input.strike || this.strikeBuffer) &&
      !this.jumpTime &&
      !this.kickRecovery &&
      !this.swingTime &&
      !this.specialFlash
    ) {
      this.strikeBuffer = 0
      this.startStrike(Math.abs(input.x) < 0.2)
    }
    if (this.pendingStrike && this.strikeProgress >= STRIKE_CONTACT) {
      this.pendingStrike = false
      this.strike()
    }

    return travelX
  }

  private faceNearest(continueCombo = false) {
    const p = this.player
    let nearest = Math.max(116, this.strikeReach),
      face = p.face
    for (const foe of this.arena.foes) {
      if (!foe.hp || foe.down || Math.abs(foe.y - p.y) >= STRIKE_LANE) continue
      const dx = foe.x - p.x
      // Finish the combo in front of us if it can still connect. A direction overrides auto-aim.
      if (continueCombo && dx * p.face >= 0 && Math.abs(dx) < this.strikeReach) return
      if (Math.abs(dx) < nearest) {
        nearest = Math.abs(dx)
        face = Math.sign(dx) || p.face
      }
    }
    // Enemies in striking range take priority over nearby scenery.
    if (nearest >= this.strikeReach) {
      for (const item of this.arena.items) {
        if (!item.hp || item.x < this.camera || item.x > this.camera + VIEW_W) continue
        const dx = item.x - p.x
        if (Math.abs(item.y - p.y) < STRIKE_LANE && Math.abs(dx) < Math.min(nearest, this.strikeReach)) {
          nearest = Math.abs(dx)
          face = Math.sign(dx) || p.face
        }
      }
    }
    p.face = face
  }

  private get strikeReach() {
    if (this.swingWeapon) return weapons[this.swingWeapon].reach
    return this.attackStep === 3 ? 88 : 73
  }

  private startStrike(autoFace: boolean) {
    // Keep the same swing timing and pose through the weapon’s last hit.
    this.swingWeapon = this.weapon?.kind
    this.attackStep = this.chainTime && !this.swingWeapon ? (this.attackStep % 3) + 1 : 1
    if (autoFace) this.faceNearest(this.attackStep > 1)
    this.chainTime = this.swingWeapon ? 0 : combatTime.chainWindow
    this.swingTime = this.strikeDuration
    this.pendingStrike = true
    this.emit({ type: 'swing', punch: this.swingWeapon ? undefined : comboImpacts[this.attackStep - 1] })
  }

  private strike() {
    const heavy = this.attackStep === 3
    const kind = this.swingWeapon
    const tool = kind && weapons[kind]
    let connected = false
    for (const foe of this.arena.foes) {
      const reach = (foe.x - this.player.x) * this.player.face
      if (
        foe.hp > 0 &&
        !foe.down &&
        reach >= -13 &&
        reach < this.strikeReach &&
        Math.abs(foe.y - this.player.y) < STRIKE_LANE
      ) {
        connected = true
        this.damage(
          foe,
          this.fighter.damage * (tool?.power ?? (heavy ? 1.5 : 1)),
          tool?.push ?? (heavy ? 18 : 6),
          kind ?? comboImpacts[this.attackStep - 1],
        )
      }
    }
    this.smash(this.strikeReach, heavy || !!kind)
    if (connected && kind && this.weapon?.kind === kind) {
      const uses = this.weapon.uses - 1
      this.weapon = uses ? { kind, uses } : undefined
      if (!uses)
        this.arena.effects.push({
          slot: this.slot,
          type: 'worn',
          kind,
          x: this.player.x,
          y: this.player.y,
          face: this.player.face,
        })
    }
  }

  private airStrike() {
    const [toe, rise] = kickBoot[this.fighter.id]
    const bootHeight = this.jumpHeight + rise
    if (bootHeight <= 68) this.smash(toe + 23, true)
    for (const foe of this.arena.foes) {
      const forward = (foe.x - this.player.x) * this.player.face
      const targetHeight = targetHeights[foe.kind] ?? 90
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
      if (foe.braced) {
        this.damage(foe, this.fighter.damage, 4, 'kick')
        continue
      }
      this.damage(foe, this.fighter.damage * 1.75, 32, 'kick')
      this.knockDown(foe)
    }
  }

  knockDown(foe: Enemy) {
    foe.windup = foe.action = foe.lunge = foe.walkDistance = 0
    foe.sweep = false
    foe.shot = false
    if (!foe.hp) return // A knockout already dropped the weapon.
    foe.braced = isBoss(foe.kind) && this.arena.difficulty !== 'easy'
    foe.down = getUpTime(foe.kind)
    this.disarm(foe)
    foe.cooldown = Math.max(foe.cooldown, foe.reaction === 'volt' ? 0.44 : 0.32)
  }

  private throwWeapon(dt: number, direction: number) {
    const p = this.player
    if (!this.throwTime) {
      if (Math.abs(direction) > 0.18) p.face = Math.sign(direction)
      this.throwBuffer = this.strikeBuffer = this.swingTime = this.chainTime = 0
      this.swingWeapon = undefined
      this.walkDistance = this.leadX = this.leadY = 0
      this.emit({ type: 'swing' })
    }
    this.throwTime += dt
    // The weapon stays in the hand until release. After this point a hit on
    // the thrower can no longer interrupt the flight or cause a second drop.
    if (this.weapon && this.throwTime >= combatTime.throwRelease) {
      this.arena.launchWeapon(this.weapon, this)
      this.weapon = undefined
    }
    if (this.throwTime >= combatTime.throwDuration) this.throwTime = 0
  }

  private special() {
    this.swingTime = this.chainTime = 0
    this.swingWeapon = undefined
    this.pendingStrike = false
    this.specialTime = SPECIAL_RECHARGE
    this.specialFlash = combatTime.specialFlash
    this.invincible = 0.55
    this.arena.bolts = this.arena.bolts.filter((bolt) => Math.abs(bolt.x - this.player.x) > 142)
    this.emit('special')
    this.smash(142, true, true)
    const hero = this.fighter.id
    for (const foe of this.arena.foes) {
      if (!foe.hp || foe.down) continue
      const dx = foe.x - this.player.x
      const close = Math.abs(dx) < 142 && Math.abs(foe.y - this.player.y) < 67
      // The pressure wave reaches the whole fight. Only the core deals damage.
      if (!close && hero !== 'roxy') continue
      foe.reactedBy = this.slot
      foe.reaction = hero === 'roxy' ? undefined : hero
      if (close) this.damage(foe, this.fighter.damage * 2.5, 0, 'special')
      this.knockDown(foe)
      foe.pickupTarget = undefined
      foe.pickupTime = foe.hurt = foe.flank = 0
      const side = Math.sign(dx) || this.player.face
      foe.face = -side
      const boss = isBoss(foe.kind)
      const motion = foe.reaction && reactions[foe.reaction]
      const distance = motion ? motion.distance * (boss ? 0.5 : 1) : boss ? 56 : close ? 112 : 76
      const height = motion ? motion.height * (boss ? 0.55 : 1) : boss ? 39 : 68
      const wall = this.camera + (side > 0 ? VIEW_W - 52 : 52)
      const travel = clamp((wall - foe.x) * side, 0, distance)
      foe.launch = { from: foe.x, to: foe.x + side * travel, height }
    }
  }

  private smash(reach: number, strong: boolean, area = false) {
    const p = this.player
    for (const item of this.arena.items) {
      if (!item.hp || item.kind === 'drop' || item.x < this.camera || item.x > this.camera + VIEW_W) continue
      const dx = (item.x - p.x) * p.face
      if (dx < (area ? -reach : -19) || dx >= reach || Math.abs(item.y - p.y) >= (area ? 67 : STRIKE_LANE))
        continue
      item.hp = strong ? 0 : item.hp - 1
      if (!item.hp) item.enemyDelay = 0.55
      item.flash = 0.11
      this.arena.effects.push({
        slot: this.slot,
        type: 'smash',
        kind: item.kind,
        broken: !item.hp,
        x: item.x,
        y: item.y,
        face: p.face,
      })
    }
  }

  private crouch(dt: number) {
    const p = this.player
    if (this.pickupTarget) {
      // Set the front foot beside the drop as the hand comes down.
      const item = this.pickupTarget
      const step = dt * this.fighter.pace
      const reach = isWeapon(item.content) ? WEAPON_PICKUP_REACH : 14
      p.x += p.face * clamp((item.x - p.x) * p.face - reach, 0, step)
      p.y += clamp(item.y - p.y, -step, step)
    }
    this.crouchTime += dt
    // Transfer a single item when the hand reaches the pavement. A hit before then cancels it.
    if (this.crouchTime >= combatTime.grab && this.pickupTarget) {
      const item = this.pickupTarget
      this.pickupTarget = undefined
      const drop = item.content
      const amount = isWeapon(drop)
        ? (item.uses ?? weapons[drop].uses)
        : Math.min(foods[drop].hp, p.maxHp - p.hp)
      if (amount && this.arena.take(item)) {
        if (isWeapon(drop)) this.weapon = { kind: drop, uses: amount }
        else p.hp += amount
        this.arena.effects.push({
          slot: this.slot,
          type: 'pickup',
          item: drop,
          amount,
          x: p.x,
          y: p.y,
          face: p.face,
        })
      }
    }
    if (this.crouchTime >= combatTime.crouch) this.crouchTime = 0
  }

  disarm(foe: Enemy) {
    if (!foe.weapon) return
    const side = Math.sign(this.player.x - foe.x) || foe.face
    if (foe.weaponUses === 0) {
      this.arena.effects.push({
        slot: this.slot,
        type: 'worn',
        kind: foe.weapon,
        x: foe.x,
        y: foe.y,
        face: foe.face,
      })
    } else this.arena.dropWeapon(foe, side * 36, foe.weapon, foe.weaponUses ?? weapons[foe.weapon].uses)
    foe.weapon = undefined
    foe.weaponUses = undefined
  }

  damage(foe: Enemy, amount: number, push: number, impact: Impact, shot?: ThrownWeapon) {
    foe.hp = Math.max(0, foe.hp - Math.round(amount))
    foe.hurt = combatTime.enemyHurt
    foe.pickupTime = 0
    foe.pickupTarget = undefined
    // Place the impact before the target moves away.
    const height = shot
      ? shot.height
      : this.swingTime
        ? Math.min(impact === 'heavy' ? 74 : 63, (targetHeights[foe.kind] ?? 90) - 12)
        : 43
    this.arena.effects.push({
      slot: this.slot,
      type: 'hit',
      impact,
      foe: foe.kind,
      knockout: foe.hp === 0,
      x: foe.x,
      y: foe.y - height,
      face: foe.face,
    })
    foe.x = clamp(
      foe.x +
        (shot?.face ?? (Math.sign(foe.x - this.player.x) || this.player.face)) *
          push *
          (isBoss(foe.kind) ? 0.42 : 1),
      this.camera + 15,
      this.camera + VIEW_W - 15,
    )
    if (!isBoss(foe.kind)) {
      foe.windup = foe.lunge = foe.flank = 0
      foe.shot = false
      foe.cooldown = Math.max(foe.cooldown, 0.21 * this.arena.tuning.recovery)
    }
    this.combo = this.comboTime > 0 ? this.combo + 1 : 1
    this.comboTime = 1.7
    this.arena.score += 10 * Math.min(5, this.combo)
    if (foe.hp === 0) {
      foe.windup = foe.action = foe.lunge = 0
      foe.sweep = false
      foe.down = fallDuration(foe)
      this.disarm(foe)
      this.arena.score += enemies[foe.kind].points
      this.emit('ko', foe)
    }
  }

  hurtPlayer(damage: number, direction: number, heavy = false) {
    if (!this.player.hp || this.jumpHeight >= 18 || this.invincible > 0) return false
    const p = this.player
    p.hp = Math.max(0, p.hp - Math.round(damage * this.arena.tuning.damage))
    p.face = -direction
    this.consecutiveHits = this.staggerWindow ? this.consecutiveHits + 1 : 1
    this.knockedDown = heavy || this.consecutiveHits >= 3 || !p.hp
    if (this.knockedDown && this.weapon) {
      // Put the grip within reach of the landing spot, even when the fall hits a wall.
      this.arena.dropWeapon(
        p,
        p.face * (WEAPON_PICKUP_REACH - FALL_DISTANCE),
        this.weapon.kind,
        this.weapon.uses,
      )
      this.weapon = undefined
    }
    this.staggerWindow = this.knockedDown ? 0 : 1.55
    p.hurt = this.knockedDown ? combatTime.playerDown : combatTime.playerHurt
    this.hitStop = this.knockedDown ? 0.05 : 0.033
    this.invincible = this.knockedDown ? combatTime.playerDown + 0.4 : 0.68
    this.walkDistance = this.leadX = this.leadY = 0
    this.swingTime = this.jumpTime = this.kickRecovery = this.specialFlash = 0
    this.swingWeapon = undefined
    this.chainTime = this.attackStep = 0
    this.jumpBuffer = this.strikeBuffer = this.specialBuffer = 0
    this.throwTime = this.throwBuffer = 0
    this.crouchTime = 0
    this.pickupTarget = undefined
    this.pendingStrike = false
    this.kickAge = -1
    this.combo = this.comboTime = 0
    this.emit({ type: 'hurt', down: this.knockedDown })
    return true
  }

  private recoil(dt: number) {
    const p = this.player
    const duration = this.knockedDown ? combatTime.playerDown : combatTime.playerHurt
    const slide = this.knockedDown ? combatTime.fallContact + 0.09 : duration
    // Integrate a decelerating shove independently of frame rate and walking.
    const remaining = (hurt: number) => Math.max(0, 1 - (duration - hurt) / slide) ** 2
    const before = p.hurt
    p.hurt = Math.max(0, before - dt)
    const push = (this.knockedDown ? FALL_DISTANCE : 19) * (remaining(before) - remaining(p.hurt))
    p.x = clamp(p.x - p.face * push, this.camera + 16, this.camera + VIEW_W - 16)
    if (
      this.knockedDown &&
      duration - before < combatTime.fallContact &&
      this.fallTime >= combatTime.fallContact
    )
      this.emit({ type: 'fall', player: true })
    if (!p.hp) p.hurt = Math.max(combatTime.rise, p.hurt)
    else if (!p.hurt) this.knockedDown = false
  }
}

export class Combat {
  readonly players: Hero[]
  readonly difficulty: Difficulty
  readonly tuning: (typeof rules)[Difficulty]
  private readonly campaign: ReturnType<typeof campaignFor>
  foes: Enemy[] = []
  bolts: Bolt[] = []
  items = streetItems(0)
  thrown: ThrownWeapon[] = []
  effects: Effect[] = []
  stage = 0
  wave = 0
  score = 0
  remaining = RUN_SECONDS
  outcome: Outcome = 'playing'
  reason = ''
  camera = 0
  gate = false
  noticeTime = DISTRICT_NOTICE
  private nextId = 1
  private backup?: Foe[]
  private checkpoint: { score: number; remaining: number; weapons: (Equipment | undefined)[] } = {
    score: 0,
    remaining: RUN_SECONDS,
    weapons: [],
  }
  private crossingTime = 0

  constructor(id: FighterId, difficulty: Difficulty = 'normal', partner?: FighterId) {
    this.difficulty = difficulty
    this.tuning = rules[difficulty]
    this.campaign = campaignFor(difficulty, partner ? 'coop' : 'solo')
    this.players = [new Hero(id, this, 0)]
    if (partner) this.players.push(new Hero(partner, this, 1))
  }

  // Solo callers use the first fighter directly.
  get fighter() {
    return this.players[0].fighter
  }
  get player() {
    return this.players[0].player
  }
  get weapon() {
    return this.players[0].weapon
  }
  get swingWeapon() {
    return this.players[0].swingWeapon
  }
  get throwTime() {
    return this.players[0].throwTime
  }
  get crouchTime() {
    return this.players[0].crouchTime
  }
  get combo() {
    return this.players[0].combo
  }
  get comboTime() {
    return this.players[0].comboTime
  }
  get jumpTime() {
    return this.players[0].jumpTime
  }
  get jumpHeight() {
    return this.players[0].jumpHeight
  }
  get kickAge() {
    return this.players[0].kickAge
  }
  get specialTime() {
    return this.players[0].specialTime
  }
  get specialFlash() {
    return this.players[0].specialFlash
  }
  get invincible() {
    return this.players[0].invincible
  }
  get swingTime() {
    return this.players[0].swingTime
  }
  get attackStep() {
    return this.players[0].attackStep
  }
  get knockedDown() {
    return this.players[0].knockedDown
  }
  get walkDistance() {
    return this.players[0].walkDistance
  }
  get nearbyItem() {
    return this.players[0].nearbyItem
  }
  get strikeDuration() {
    return this.players[0].strikeDuration
  }
  get strikeProgress() {
    return this.players[0].strikeProgress
  }
  get fallTime() {
    return this.players[0].fallTime
  }
  get retractingKick() {
    return this.players[0].retractingKick
  }
  set weapon(value: Equipment | undefined) {
    this.players[0].weapon = value
  }

  get district() {
    return this.campaign[this.stage]
  }
  get crossing() {
    return this.crossingTime > 0
  }
  get districtFade() {
    return Math.min(1, this.crossingTime / DISTRICT_FADE, (CROSSING_TIME - this.crossingTime) / DISTRICT_FADE)
  }
  get boss() {
    return this.foes.find((f) => isBoss(f.kind) && f.hp > 0)
  }
  emit(cue: Cue | PlayerCue, a: Pick<Actor, 'x' | 'y' | 'face'> = this.player, slot?: number) {
    const event = typeof cue === 'string' ? { type: cue } : cue
    this.effects.push({ ...event, slot, x: a.x, y: a.y, face: a.face })
  }

  drainEffects() {
    return this.effects.splice(0)
  }

  step(seconds: number, input: Controls, partner: Controls = neutral) {
    if (this.outcome !== 'playing' || seconds <= 0) return
    let dt = Math.min(seconds, 0.05)
    if (this.crossing) {
      const before = this.crossingTime
      this.crossingTime = Math.max(0, before - dt)
      if (before > CROSSING_TIME / 2 && this.crossingTime <= CROSSING_TIME / 2) {
        this.stage++
        this.checkpoint = {
          score: this.score,
          remaining: this.remaining,
          weapons: this.players.map(({ weapon }) => weapon && { ...weapon }),
        }
        this.startDistrict(true)
      }
      for (const h of this.players) h.remember(h.slot ? partner : input)
      return
    }
    for (const h of this.players) h.buffer(dt, h.slot ? partner : input)
    // One shared hit stop, even if both players are caught in a slam.
    const pause = Math.min(dt, Math.max(...this.players.map((h) => h.hitStop)))
    if (pause) {
      for (const h of this.players) h.hitStop = Math.max(0, h.hitStop - pause)
      dt -= pause
      if (!dt) return
    }
    if (this.defeated) {
      for (const h of this.players) h.advance(dt, neutral)
      this.updateThrows(dt)
      if (this.players.every((h) => h.player.hurt <= combatTime.rise)) this.finish('lost', 'Fighter down')
      return
    }
    this.remaining = Math.max(0, this.remaining - dt)
    if (this.remaining <= 0) {
      this.finish('lost', 'Time ran out')
      return
    }
    this.noticeTime = Math.max(0, this.noticeTime - dt)
    const travel = this.players.map((h) => h.advance(dt, h.slot ? partner : input))
    for (const item of this.items) {
      item.flash = Math.max(0, item.flash - dt)
      if (item.enemyDelay) item.enemyDelay = Math.max(0, item.enemyDelay - dt)
    }
    this.updateThrows(dt)
    this.updateBolts(dt)
    if (this.defeated) return
    this.assignWeapons()
    for (const foe of this.foes) {
      this.updateEnemy(foe, dt)
      if (this.defeated) return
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
      // Let the last hostile throws land safely. A late KO would pin the shared camera between waves.
      if (this.players.length > 1) {
        for (const shot of this.thrown) if (shot.thrower !== 'player') shot.deflected = true
      }
      for (const h of this.players) h.clearWave()
      if (this.stage === this.campaign.length - 1 && this.wave === this.district.waves.length) {
        this.score += Math.ceil(this.remaining) * 5
        this.finish('won')
        return
      }
    }
    if (!this.gate) this.scrollStreet(travel)
  }

  private get defeated() {
    return this.players.every((h) => h.player.hp <= 0)
  }

  private scrollStreet(travel: number[]) {
    const start = districtStarts[this.stage]
    const wave = this.district.waves[this.wave]
    const end = start + this.district.width - VIEW_W
    const lock = wave ? clamp(start + wave.at - CAMERA_ANCHOR, start, end) : end
    const front = Math.max(...this.players.map((h) => h.player.x))
    const rear = Math.min(...this.players.map((h) => h.player.x))
    // The front fighter leads, but the camera cannot leave the other fighter behind.
    const target = clamp(Math.min(front - CAMERA_ANCHOR, rear - 16), start, lock)
    const travelX = target >= this.camera ? Math.max(...travel) : Math.min(...travel)
    const distance = target - this.camera
    const pan = travelX * (1 + 0.65 * Math.min(1, Math.abs(distance) / 100))
    this.camera += clamp(distance, Math.min(0, pan), Math.max(0, pan))
    if (this.players.length > 1) {
      for (const h of this.players)
        h.player.x = clamp(h.player.x, this.camera + 16, this.camera + VIEW_W - 16)
    }
    if (wave && front >= start + wave.at && this.camera >= lock) {
      this.gate = true
      this.wave++
      this.backup = wave.backup
      this.emit('wave')
      this.spawnEnemies(wave.foes)
    } else if (
      !wave &&
      this.stage < this.campaign.length - 1 &&
      travelX > 0 &&
      front >= start + this.district.width - 32
    ) {
      this.crossingTime = CROSSING_TIME
    }
  }

  launchWeapon(gear: Equipment, source: Hero | Enemy) {
    const actor = source instanceof Hero ? source.player : source
    const jump = source instanceof Hero ? source.jumpHeight : 0
    this.thrown.push({
      ...gear,
      thrower: source instanceof Hero ? 'player' : source.kind,
      slot: source instanceof Hero ? source.slot : undefined,
      x: actor.x + actor.face * THROW_OFFSET,
      y: actor.y,
      face: actor.face,
      height: THROW_HEIGHT + jump,
      lift: THROW_LIFT - 2 * jump,
      age: 0,
      deflected: false,
    })
  }

  private updateThrows(dt: number) {
    if (!this.thrown.length) return
    this.thrown = this.thrown.filter((shot) => {
      const { kind, face } = shot
      const tool = weapons[kind]
      // Sweep from the shoulder on release so a point-blank throw also connects.
      const start = shot.age ? shot.x : shot.x - THROW_OFFSET * face
      const gravity = shot.deflected ? 1550 : THROW_GRAVITY
      shot.age += dt
      shot.x += face * (shot.deflected ? -105 : tool.throwSpeed) * dt
      shot.height += (shot.lift - (gravity * dt) / 2) * dt
      shot.lift -= gravity * dt
      if (!shot.deflected && shot.height > 0) {
        const hit = !this.defeated && this.hitWithThrow(shot, start)
        const bounded = this.weaponX(shot.x)
        if (hit || shot.x !== bounded) {
          shot.x = bounded
          shot.deflected = true
          shot.lift = 40
        }
      }
      if (shot.height > 0) return true
      const delay =
        shot.thrower !== 'player' && this.players.some((h) => h.knockedDown) ? PLAYER_DROP_DELAY : 0.35
      this.placeWeapon(shot, shot.x, shot.y, delay)
      this.emit('land', shot)
      return false
    })
  }

  private hitWithThrow(shot: ThrownWeapon, start: number) {
    const { thrower, kind, face } = shot
    const crosses = (x: number) => (x - start) * face >= -12 && (x - shot.x) * face <= 24
    if (thrower !== 'player') {
      const ordered = [...this.players].sort((a, b) => (a.player.x - b.player.x) * face)
      for (const h of ordered) {
        const p = h.player
        if (Math.abs(p.y - shot.y) >= THROW_LANE || !crosses(p.x)) continue
        if (!h.hurtPlayer(enemies[thrower].damage + weapons[kind].bonus, face, true)) continue
        shot.x = p.x - face * 18
        this.emit(kind, p)
        return true
      }
      return false
    }
    let target: Enemy | undefined
    let nearest = Infinity
    for (const foe of this.foes) {
      if (!foe.hp || foe.down || Math.abs(foe.y - shot.y) >= STRIKE_LANE) continue
      if (shot.height > (targetHeights[foe.kind] ?? 90) + 20) continue
      const distance = (foe.x - start) * face
      if (distance >= nearest || !crosses(foe.x)) continue
      target = foe
      nearest = distance
    }
    if (!target) return false
    shot.x = target.x - face * 18
    const owner = this.players[shot.slot ?? 0]
    owner.damage(target, owner.fighter.damage * weapons[kind].power * 0.8, 32, kind, shot)
    owner.knockDown(target)
    return true
  }

  // Both sides can reach for an item. Only the first hand to make contact takes it.
  take(item: StreetItem) {
    const index = this.items.indexOf(item)
    if (index < 0 || item.hp) return false
    this.items.splice(index, 1)
    return true
  }

  private weaponX(x: number) {
    return clamp(x, this.camera + 34, this.camera + VIEW_W - 34)
  }

  private placeWeapon({ kind, uses }: Equipment, x: number, y: number, enemyDelay: number) {
    this.items.push({
      kind: 'drop',
      content: kind,
      x: this.weaponX(x),
      y: clamp(y, LANE_TOP, LANE_BOTTOM),
      hp: 0,
      flash: 0,
      uses,
      enemyDelay,
    })
  }

  dropWeapon(owner: Actor, offset: number, kind: Weapon, uses: number) {
    // Give the fighter time to land and stand before another rival can take the drop.
    const enemyDelay = owner.id <= 0 ? PLAYER_DROP_DELAY : 0.8
    this.emit(kind === 'bat' ? 'batDrop' : 'pipeDrop', owner)
    this.placeWeapon({ kind, uses }, owner.x + offset, owner.y + 9, enemyDelay)
  }

  private coopSpawnX(preferred: number, y: number) {
    // Both edges can be occupied. Find space for the whole crew, including
    // enemies that already took a fallback position during this spawn.
    const clearance = (x: number) => {
      const heroGap = Math.min(...this.players.map((h) => Math.abs(h.player.x - x))) - 84
      if (heroGap < 0) return -Infinity
      return Math.min(heroGap, ...this.foes.map((f) => magnitude(f.x - x, f.y - y) - 48))
    }
    let best = preferred
    let space = clearance(best)
    if (space >= 0) return best
    for (let x = this.camera + 40; x <= this.camera + VIEW_W - 40; x += 10) {
      const gap = clearance(x)
      if (gap > space) {
        best = x
        space = gap
      }
    }
    return best
  }

  private spawnEnemies(kinds: Foe[], flanking = false) {
    const counts = [0, 0]
    const loadout = crewWeapons(kinds, this.stage, this.wave, flanking, this.difficulty)
    kinds.forEach((kind, i) => {
      let left = flanking ? i % 2 === 0 : i % 3 === 2
      // A player can finish the previous crew with their back against either wall.
      // Never drop reinforcements directly onto them.
      const px = this.players[i % this.players.length].player.x - this.camera
      if (px < 130) left = false
      if (px > VIEW_W - 130) left = true
      const slot = counts[Number(left)]++
      const inset = Math.min(42 + slot * 54, (left ? px : VIEW_W - px) - 96)
      const preferred = this.camera + (left ? inset : VIEW_W - inset)
      const y = LANE_TOP + 10 + ((slot * 35 + this.wave * 13) % 68)
      const x = this.players.length === 2 ? this.coopSpawnX(preferred, y) : preferred
      const bonus = this.players.length === 2 && isBoss(kind) ? this.tuning.coop.bossHpBonus : 0
      const hp = Math.round((enemies[kind].hp * (100 + bonus)) / 100)
      this.foes.push({
        id: this.nextId++,
        kind,
        weapon: loadout[i],
        pickupTime: 0,
        x,
        y,
        face: x < this.camera + px ? 1 : -1,
        hp,
        maxHp: hp,
        walkDistance: 0,
        hurt: 0,
        action: 0,
        windup: 0,
        windupTotal: combatTime.enemyWindup,
        cooldown: (0.43 + i * 0.1) * this.tuning.recovery,
        turns: 0,
        sweep: false,
        shot: false,
        flank: 0,
        braced: false,
        down: 0,
        lunge: 0,
      })
    })
  }

  private enemyHit(foe: Enemy, reach: number, lane: number) {
    const heavy = isCharge(foe) || foe.kind === 'captain' || (foe.kind === 'bruiser' && foe.turns % 3 === 0)
    const bonus = foe.weapon ? weapons[foe.weapon].bonus : 0
    let connected = false
    for (const h of this.players) {
      const dx = h.player.x - foe.x
      const dy = h.player.y - foe.y
      if (Math.abs(dx) >= reach || Math.abs(dy) >= lane || dx * foe.face <= -15) continue
      if (h.hurtPlayer(enemies[foe.kind].damage + bonus, foe.face, heavy)) connected = true
    }
    if (connected && foe.weapon) foe.weaponUses = (foe.weaponUses ?? weapons[foe.weapon].uses) - 1
  }

  private updateBolts(dt: number) {
    if (!this.bolts.length) return
    if (!this.foes.some((foe) => foe.hp > 0)) {
      this.bolts = []
      return
    }
    this.bolts = this.bolts.filter((bolt) => {
      bolt.x += bolt.vx * dt
      for (const h of this.players) {
        if (
          h.player.hp &&
          Math.abs(bolt.x - h.player.x) < 20 &&
          Math.abs(bolt.y - h.player.y) < BOLT_LANE &&
          h.jumpHeight < 18
        ) {
          h.hurtPlayer(enemies.wasp.damage, Math.sign(bolt.vx))
          return false
        }
      }
      return bolt.x > this.camera && bolt.x < this.camera + VIEW_W
    })
  }

  private releaseAttack(foe: Enemy, enraged: boolean) {
    const boss = isBoss(foe.kind)
    foe.braced = false
    foe.action = combatTime.enemyStrike
    this.emit(foe.sweep ? 'slam' : foe.shot === 'bolt' ? 'zap' : 'enemySwing', foe)
    if (foe.weapon && foe.shot === 'weapon') {
      const kind = foe.weapon
      this.launchWeapon({ kind, uses: foe.weaponUses ?? weapons[kind].uses }, foe)
      foe.weapon = undefined
      foe.weaponUses = undefined
    } else if (foe.weapon) {
      this.enemyHit(foe, weapons[foe.weapon].reach, STRIKE_LANE)
    } else if (foe.shot === 'bolt') {
      this.bolts.push({ x: foe.x + foe.face * 33, y: foe.y, vx: foe.face * (193 + this.tuning.speed * 75) })
    } else if (isCharge(foe)) {
      foe.lunge = rushes[foe.kind].time
      if (foe.kind === 'hound') this.emit('snarl', foe)
    } else if (foe.sweep) {
      for (const h of this.players) {
        const dx = (h.player.x - foe.x) / SLAM_RADIUS.x
        const dy = (h.player.y - foe.y) / SLAM_RADIUS.y
        if (magnitude(dx, dy) < 1)
          h.hurtPlayer(enemies[foe.kind].damage + 4, Math.sign(dx) || foe.face, true)
      }
    } else {
      if (foe.kind === 'captain') foe.lunge = 0.195
      this.enemyHit(foe, boss || foe.kind === 'rebel' ? 93 : 72, 32)
    }
    const recovery = boss ? (enraged ? 0.58 : 0.9) : foe.shot ? 1.4 : foe.weapon ? 1.23 : 1.02
    const pace = boss && this.players.length === 2 ? this.tuning.coop.bossRecovery : 1
    foe.cooldown = (recovery + (foe.id % 3) * 0.07) * this.tuning.recovery * pace
  }

  private assignWeapons() {
    // Send one nearby free rival per weapon. A committed attack always finishes first.
    for (const item of this.items) {
      if (
        item.hp ||
        item.enemyDelay ||
        !isWeapon(item.content) ||
        this.players.some((h) => h.pickupTarget === item)
      )
        continue
      if (item.x < this.camera || item.x > this.camera + VIEW_W) continue
      if (this.foes.some((f) => f.pickupTarget === item)) continue
      let nearest: Enemy | undefined
      let distance: number = this.tuning.weaponRange
      for (const foe of this.foes) {
        if (
          !foe.hp ||
          foe.down ||
          foe.hurt ||
          foe.windup ||
          foe.action ||
          foe.lunge ||
          foe.weapon ||
          foe.pickupTarget ||
          foe.pickupTime ||
          !canWield(foe.kind)
        )
          continue
        const dx = item.x - foe.x
        const dy = item.y - foe.y
        const d = magnitude(dx, dy / ENEMY_LANE_SCALE)
        if (d >= distance) continue
        // Don't run through a standing opponent to fetch something on the far side.
        if (
          this.players.some((h) => {
            const gap = h.player.x - foe.x
            return !h.knockedDown && gap * dx > 0 && Math.abs(dx) > Math.abs(gap) + 38
          })
        )
          continue
        distance = d
        nearest = foe
      }
      if (nearest) {
        nearest.flank = 0
        nearest.pickupTarget = item
      }
    }
  }

  private collectWeapon(foe: Enemy, dt: number) {
    const item = foe.pickupTarget
    if (item) {
      if (!this.items.includes(item) || !isWeapon(item.content)) {
        foe.pickupTarget = undefined
        foe.pickupTime = 0
        return
      }
      const dx = item.x - foe.x
      const dy = item.y - foe.y
      foe.face = Math.sign(dx) || foe.face
      if (Math.abs(dx) > 24 || Math.abs(dy) > 5) {
        const step = enemies[foe.kind].speed * this.tuning.speed * dt
        this.walkEnemy(foe, foe.face * Math.max(0, Math.abs(dx) - 21), dy, step)
        return
      }
      foe.walkDistance = 0
      if (foe.pickupTime + dt >= combatTime.enemyGrab && this.take(item)) {
        foe.weapon = item.content
        foe.weaponUses = item.uses ?? weapons[item.content].uses
        foe.pickupTarget = undefined
        // Let them get upright and close in before the first swing with a new weapon.
        const recovery = combatTime.enemyPickup - combatTime.enemyGrab + 1.1 * this.tuning.recovery
        foe.cooldown = Math.max(foe.cooldown, recovery)
        this.emit('pickupEnemy', foe)
      }
    }
    foe.pickupTime += dt
    if (foe.pickupTime >= combatTime.enemyPickup) foe.pickupTime = 0
  }

  private target(foe: Enemy) {
    if (this.players.length === 1) return this.players[0]
    // Split a nearby crew between fighters, but take a much closer opening and ignore KOs.
    const cost = (h: Hero) => {
      if (!h.player.hp) return Infinity
      const distance = magnitude(h.player.x - foe.x, (h.player.y - foe.y) / ENEMY_LANE_SCALE)
      return distance + (h.knockedDown ? 140 : 0) + (foe.id % 2 === h.slot ? 0 : 82)
    }
    return cost(this.players[0]) <= cost(this.players[1]) ? this.players[0] : this.players[1]
  }

  private updateEnemy(foe: Enemy, dt: number) {
    if (foe.down > 0 || foe.hp <= 0) {
      const airborne = fallProgress(foe) < 0.4
      foe.down = Math.max(0, foe.down - dt)
      if (foe.launch) {
        const { from, to } = foe.launch
        const t = launchProgress(foe)
        foe.x = from + (to - from) * t * (1.4 - 0.4 * t)
        if (t >= 1) foe.launch = undefined
      }
      if (airborne && fallProgress(foe) >= 0.4) this.emit({ type: 'fall', player: false }, foe)
      if (!foe.down) foe.reaction = undefined
      return
    }
    foe.hurt = Math.max(0, foe.hurt - dt)
    foe.action = Math.max(0, foe.action - dt)
    if (!foe.action && !foe.windup) foe.shot = false
    // Let the last swing follow through before the weapon breaks.
    if (!foe.action && foe.weaponUses === 0) this.target(foe).disarm(foe)
    foe.cooldown = Math.max(0, foe.cooldown - dt)
    if (foe.pickupTarget || foe.pickupTime) {
      this.collectWeapon(foe, dt)
      return
    }
    const captain = foe.kind === 'captain'
    const enraged = captain && foe.hp <= foe.maxHp / 2
    if (foe.lunge > 0) {
      const speed = isCharge(foe) ? rushes[foe.kind].speed : 185
      const step = foe.face * speed * Math.min(foe.lunge, dt)
      foe.lunge = Math.max(0, foe.lunge - dt)
      foe.x = clamp(foe.x + step, this.camera + 16, this.camera + VIEW_W - 16)
      this.enemyHit(foe, captain ? 73 : CHARGE_REACH, captain ? 32 : CHARGE_LANE)
      return
    }
    if (foe.windup > 0) {
      foe.windup = Math.max(0, foe.windup - dt)
      if (!foe.windup) this.releaseAttack(foe, enraged)
      return
    }
    if ((!foe.braced && foe.hurt > 0.06) || foe.action > 0) return

    const h = this.target(foe)
    const dx = h.player.x - foe.x
    const dy = h.player.y - foe.y
    const distance = Math.abs(dx)
    foe.face = Math.sign(dx) || foe.face
    const charge = canCharge(foe.kind) && foe.turns % 2 === 0 ? rushes[foe.kind] : undefined
    // Wasps fire from standoff range, then dive in for a punishable melee pass.
    const bolt = foe.kind === 'wasp' && foe.turns % 2 === 0 && distance > 83
    // Punish retreating or holding ground. Keep the weapon for a swing against a rush.
    const toss =
      foe.weapon &&
      distance > weapons[foe.weapon].reach + 48 &&
      distance <= 275 &&
      Math.abs(dy) < THROW_LANE &&
      (h.stationaryTime >= 0.7 || h.leadX * foe.face > 0)
    const skilled = foe.braced || this.difficulty === 'hard' || this.difficulty === 'extreme'
    let reach = isBoss(foe.kind) || foe.kind === 'rebel' ? 86 : 65
    if (foe.weapon) reach = weapons[foe.weapon].reach - (skilled ? 22 : 34)
    if (bolt) reach = 290
    if (charge) {
      reach = charge.time * charge.speed + CHARGE_REACH - 14
    }
    const lane = bolt ? 14 : charge ? 20 : 27
    const attackTime =
      (foe.weapon
        ? weapons[foe.weapon].windup
        : captain
          ? combatTime.captainWindup
          : combatTime.enemyWindup) * this.tuning.windup
    const waitingForLanding = skilled && !charge && !bolt && h.jumpTime > attackTime + 0.13
    const waitingForRise = h.knockedDown && h.player.hurt > combatTime.rise
    const closing = Math.max(0, -foe.face * h.leadX)
    const inRange = toss || (distance - closing < reach && Math.abs(dy) < lane)
    if (!foe.flank && !foe.cooldown && !h.attackGap && !waitingForLanding && !waitingForRise && inRange) {
      // Commit to a lane and facing for the windup. Movement can still bait a miss.
      foe.turns++
      foe.shot = toss ? 'weapon' : bolt ? 'bolt' : false
      foe.sweep = foe.kind === 'marcos' ? !charge : captain && foe.turns % (enraged ? 2 : 3) === 0
      foe.windup = foe.windupTotal = windupTime(foe) * this.tuning.windup
      h.attackGap = this.tuning.attackGap
      foe.walkDistance = 0
      return
    }
    const speed = enemies[foe.kind].speed * this.tuning.speed * (enraged ? 1.3 : 1)
    this.pursue(foe, h, speed * dt, reach, !!charge || bolt, waitingForLanding)
  }

  private pursue(foe: Enemy, h: Hero, step: number, reach: number, ranged: boolean, waiting: boolean) {
    const p = h.player
    const side = -foe.face
    const distance = Math.abs(foe.x - p.x)
    const screenX = p.x - this.camera
    const openLane = p.y < (LANE_TOP + LANE_BOTTOM) / 2 ? 1 : -1
    let ahead = 0
    let covered = false
    for (const ally of this.foes) {
      if (ally === foe || !ally.hp || ally.down) continue
      if (this.players.length > 1 && this.target(ally) !== h) continue
      const offset = (ally.x - p.x) * side
      if (offset < 0 || ally.flank) covered = true
      else if (offset < distance && ally.cooldown <= foe.cooldown) ahead++
    }

    // One attacker circles around the player through the wider lane.
    // Stop trying to flank a wall, or a player who has already passed us.
    const roomBehind = side > 0 ? screenX : VIEW_W - screenX
    const supporting = ahead > 0 && this.difficulty !== 'easy' && !ranged && !isBoss(foe.kind)
    if (supporting && !foe.flank && !covered && roomBehind > 96 && distance < 245) {
      foe.flank = -side
    }
    if (foe.flank) {
      const room = foe.flank < 0 ? screenX : VIEW_W - screenX
      if ((foe.x - p.x) * foe.flank > 42 || room < 65) foe.flank = 0
    }

    // Step into punching distance during recovery so players can punish a miss.
    let spacing = foe.weapon && foe.cooldown ? 58 : ranged ? reach - 28 : reach - 16
    // Between two heroes, backing up to fire can swap the chosen target every frame.
    // Line up the shot or charge from here instead of retreating into the other hero.
    if (ranged && this.players.some((other) => other.player.hp && (other.player.x - foe.x) * side > 0))
      spacing = Math.min(spacing, distance)
    let offset = ((foe.id % 3) - 1) * 7
    if (foe.flank) {
      spacing = 55
      offset = openLane * 42
      step *= 1.22
    } else if (supporting) {
      spacing += 45 * ahead
      offset = openLane * (ahead % 2 ? 32 : -22)
    } else if (waiting && h.kickAge >= 0 && h.player.face === side && this.difficulty === 'extreme') {
      // Step outside an extended boot, then close on landing.
      spacing = 101
    }
    const targetX = clamp(p.x + (foe.flank || side) * spacing, this.camera + 16, this.camera + VIEW_W - 16)
    const targetY = clamp(p.y + h.leadY + offset, LANE_TOP, LANE_BOTTOM)
    if (foe.flank) foe.face = foe.flank
    this.walkEnemy(foe, targetX - foe.x, targetY - foe.y, step)
  }

  private walkEnemy(foe: Enemy, dx: number, dy: number, step: number) {
    const vx = clamp(dx, -step, step)
    const vy = clamp(dy, -step * ENEMY_LANE_SCALE, step * ENEMY_LANE_SCALE)
    const travel = magnitude(vx, vy / ENEMY_LANE_SCALE)
    foe.walkDistance = travel > 0.01 ? foe.walkDistance + travel : 0
    foe.x += vx
    foe.y += vy
  }

  retry() {
    if (this.outcome !== 'lost') return
    this.outcome = 'playing'
    if (this.remaining <= 0) {
      this.stage = 0
      this.checkpoint = { score: 0, remaining: RUN_SECONDS, weapons: [] }
    }
    this.score = this.checkpoint.score
    this.remaining = this.checkpoint.remaining
    this.effects = []
    this.reason = ''
    this.crossingTime = 0
    this.startDistrict()
  }

  private startDistrict(crossing = false) {
    this.camera = districtStarts[this.stage]
    this.gate = false
    this.backup = undefined
    this.foes = []
    this.bolts = []
    this.items = streetItems(this.stage)
    this.thrown = []
    this.wave = 0
    this.noticeTime = DISTRICT_NOTICE
    for (const h of this.players) {
      if (crossing) h.enterDistrict()
      else h.reset(this.checkpoint.weapons[h.slot])
    }
  }

  private finish(outcome: 'won' | 'lost', reason = '') {
    this.outcome = outcome
    this.reason = reason
    this.emit(outcome === 'won' ? 'win' : 'lose')
  }
}
