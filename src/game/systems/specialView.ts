import Phaser from 'phaser'
import {
  clamp,
  fallProgress,
  launchProgress,
  SPECIAL_RECHARGE,
  MAX_VIEW_HEIGHT,
  VIEW_H,
  VIEW_W,
} from '../core/combat'
import type { Hero as Fighter, Effect, Enemy } from '../core/combat'

// The tallest fullscreen camera is 4:3. Keep room above the original sky for flashes and bolts.
const sky = MAX_VIEW_HEIGHT - VIEW_H
type Ink = CanvasRenderingContext2D
type Hero = { x: number; y: number; face: number; armed: boolean }
const paint = { fuse: crossfire, volt: thunderbolt, brick: earthquake, roxy: sonicBoom }
const unit = (x: number) => clamp(x, 0, 1)
const ease = (t: number) => 1 - (1 - unit(t)) ** 3
// Stable particle paths even when the frame rate changes or the game pauses.
const seed = (i: number) => (((Math.sin(i * 134.51 + 37.1) * 43758.54) % 1) + 1) % 1

function path(ctx: Ink, points: number[], color: string, width = 0) {
  ctx.beginPath()
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(Math.round(points[i]), Math.round(points[i + 1]))
  if (width) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  } else {
    ctx.fillStyle = color
    ctx.fill()
  }
}

function glow(ctx: Ink, x: number, y: number, w: number, h: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(w, h)
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  light.addColorStop(0, color)
  light.addColorStop(1, color.slice(0, 7) + '00')
  ctx.fillStyle = light
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

function flare(ctx: Ink, x: number, y: number, radius: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(radius, radius)
  ctx.fillStyle = color
  for (const angle of [0, Math.PI / 4]) {
    ctx.rotate(angle)
    ctx.beginPath()
    ctx.moveTo(0, -1)
    for (let i = 0; i < 4; i++) {
      ctx.quadraticCurveTo(0, 0, 1, 0)
      ctx.rotate(Math.PI / 2)
    }
    ctx.fill()
    ctx.scale(0.54, 0.54)
  }
  ctx.restore()
}

// Two reusable canvases sandwich the fighter sprites. The street scrolls under
// the burst, which stays at the point of impact even if the player walks away.
function layer(scene: Phaser.Scene, key: string, depth: number) {
  const texture = scene.textures.createCanvas(key, VIEW_W, MAX_VIEW_HEIGHT)!
  const image = scene.add.image(0, -sky, key).setOrigin(0).setDepth(depth).setVisible(false)
  return { image, ink: texture.getContext() }
}

export class SpecialView {
  private back: ReturnType<typeof layer>
  private front: ReturnType<typeof layer>
  private origin?: Effect
  private reduced: boolean
  private masks = new WeakMap<Phaser.Textures.Frame, ReturnType<typeof impactMask>>()

  constructor(scene: Phaser.Scene, reduced: boolean, slot: number) {
    this.back = layer(scene, 'special-back-' + slot, 2)
    this.front = layer(scene, 'special-front-' + slot, 480)
    this.reduced = reduced
  }

  start(e: Effect, run: Fighter) {
    this.origin = e
    if (this.reduced) return
    const camera = this.back.image.scene.cameras.main
    if (run.fighter.id === 'brick') camera.shake(340, new Phaser.Math.Vector2(0.005, 0.016), true)
    else camera.shake(110, 0.004, true)
  }

  // The hero clears both layers first. Follow each victim's actual frame, flip and height in the air.
  drawTarget(foe: Enemy, sprite: Phaser.GameObjects.Sprite, run: Fighter) {
    if (!this.origin || !foe.reaction) return
    const back = this.back.ink
    const front = this.front.ink
    const age = SPECIAL_RECHARGE - run.specialTime
    const alpha = unit((0.75 - fallProgress(foe)) / 0.29) * sprite.alpha
    if (!alpha) return
    if (foe.reaction === 'brick') {
      if (!this.reduced) rubble(back, front, sprite.x, sprite.y, foe, age)
      return
    }
    const electric = foe.reaction === 'volt'
    const frame = sprite.frame
    let mask = this.masks.get(frame)
    if (!mask) {
      mask = impactMask(frame, electric)
      this.masks.set(frame, mask)
    }
    const phase = this.reduced ? 0 : Math.floor(age * 18) + foe.id * 7
    for (const ctx of [back, front]) {
      ctx.save()
      ctx.imageSmoothingEnabled = false
      ctx.setTransform(sprite.scaleX * (sprite.flipX ? -1 : 1), 0, 0, sprite.scaleY, sprite.x, sprite.y + sky)
      const anchor = sprite.flipX ? frame.realWidth - sprite.displayOriginX : sprite.displayOriginX
      ctx.translate(-anchor, -sprite.displayOriginY)
      ctx.globalAlpha = alpha
    }
    const { image, points } = mask
    back.drawImage(image, -3, 0)
    back.drawImage(image, 3, 0)
    back.drawImage(image, 0, -3)
    front.globalAlpha = alpha * (electric ? 0.42 + 0.21 * seed(phase) : 0.33)
    front.drawImage(image, 0, 0)
    front.globalAlpha = alpha
    if (electric) shock(back, front, points, phase)
    else ignite(back, front, points, phase)
    back.restore()
    front.restore()
  }

  draw(run: Fighter, body: Phaser.GameObjects.Sprite, weapon?: Phaser.GameObjects.Image) {
    if (!this.origin) return
    const age = SPECIAL_RECHARGE - run.specialTime
    const { x, y, face } = this.origin
    const left = Math.round(x - run.camera),
      top = Math.round(y)
    const active = age < 1.05
    for (const { image, ink } of [this.back, this.front]) {
      image.setVisible(active)
      if (!active) continue
      ink.setTransform(1, 0, 0, 1, 0, 0)
      ink.clearRect(0, 0, VIEW_W, MAX_VIEW_HEIGHT)
      if (image === this.back.image && !this.reduced) {
        ink.fillStyle = '#0b071b'
        ink.globalAlpha = 0.48 * unit((0.51 - age) / 0.29)
        ink.fillRect(0, 0, VIEW_W, MAX_VIEW_HEIGHT)
      }
      ink.setTransform(face, 0, 0, 1, left, top + sky)
      ink.globalAlpha = 1
      ink.lineJoin = 'bevel'
    }
    if (!active) {
      this.origin = undefined
      return
    }
    // Use the weapon's grip while armed. Keep the street effects anchored at impact.
    const source = weapon ?? body
    paint[run.fighter.id](this.back.ink, this.front.ink, age, this.reduced, {
      x: (source.x - left) * face,
      y: source.y - top,
      face: run.player.face * face,
      armed: !!weapon,
    })
  }
}

// A hooked tongue of fire, with a split tip and a bright, shorter inner core.
function flame(ctx: Ink, x: number, y: number, width: number, height: number, bend: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.transform(width, 0, -bend, height, 0, 0)
  for (const color of ['#d41a1a', '#ff550d', '#ffb21d', '#fff491']) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(-0.15, 0)
    ctx.bezierCurveTo(-0.82, -0.12, -0.26, -0.45, -0.41, -0.64)
    ctx.lineTo(-0.19, -0.48)
    ctx.bezierCurveTo(-0.23, -0.77, 0.16, -0.76, 0.08, -1)
    ctx.bezierCurveTo(0.42, -0.8, -0.02, -0.54, 0.18, -0.4)
    ctx.lineTo(0.39, -0.59)
    ctx.bezierCurveTo(0.31, -0.37, 0.81, -0.12, 0.13, 0)
    ctx.fill()
    ctx.scale(0.77, 0.81)
  }
  ctx.restore()
}

function crossfire(back: Ink, front: Ink, t: number, reduced: boolean, hero: Hero) {
  const rise = ease(t / 0.19)
  const heat = unit((0.62 - t) / 0.36)
  back.globalAlpha = heat
  glow(back, 14, -59, 223, 162, '#ff4304d9')
  glow(back, 0, 1, 183, 23, '#ffb42ae0')
  for (let i = -5; i <= 5; i++) {
    const u = unit((t - 0.014 * Math.abs(i)) / (0.51 + 0.14 * seed(i)))
    if (!u || u === 1) continue
    const x = i * (15 + 11 * rise)
    const flicker = Math.sin(24 * t + i * 2)
    const h = (68 + 69 * seed(i + 10) + 10 * flicker) * Math.sin(Math.PI * Math.sqrt(u))
    flame(back, x, 3 - 42 * u ** 3, 56 - 24 * u, h, x * 0.22 + flicker * 13)
  }
  // The fist carves a rising crescent out of the fire.
  const sweep = unit((0.44 - t) / 0.2)
  back.globalAlpha = sweep
  back.save()
  back.translate(4, -8 - 60 * rise - 64 * t)
  back.rotate(0.45 - rise * 0.63 - 0.73 * t)
  back.scale(rise, rise)
  for (const color of ['#f82e0b', '#ff8d0a', '#ffed45', '#fffad6']) {
    back.fillStyle = color
    back.beginPath()
    back.moveTo(-97, 60)
    back.bezierCurveTo(-12, 123, 128, 78, 95, -59)
    back.lineTo(86, -40)
    back.quadraticCurveTo(79, -98, 22, -111)
    back.quadraticCurveTo(60, -85, 58, -51)
    back.lineTo(44, -65)
    back.bezierCurveTo(92, 29, 10, 106, -97, 60)
    back.fill()
    back.translate(-1, 0)
    back.scale(0.925, 0.93)
  }
  back.restore()
  if (t < 0.28) {
    const x = hero.armed ? hero.x : hero.x + 35 * hero.face
    const y = hero.armed ? hero.y : hero.y - 32 - 49 * unit(t / 0.055)
    front.globalAlpha = unit((0.28 - t) / 0.065)
    glow(front, x, y - 9, 48, 53, '#ff7014b0')
    flame(front, x, y, 28, 22 + 36 * rise, 13 * hero.face)
  }
  if (reduced) return
  for (let i = 0; i < 66; i++) {
    const life = unit(t / (0.35 + 0.65 * seed(i + 77)))
    if (life === 1) continue
    const x = (seed(i) - 0.5) * (172 + 215 * ease(life)) + 8 * Math.sin(i + t * 15)
    const y = -life * (92 + 184 * seed(2 * i)) - 83 * seed(i + 13)
    front.globalAlpha = unit(t * 11) * (1 - life ** 3)
    front.fillStyle = ['#ff5423', '#ffcb33', '#fff9be'][i % 3]
    front.fillRect(Math.round(x), Math.round(y), 2 + (i % 3), 2 + (i % 7))
  }
}

// Each return stroke keeps the main bends of the bolt but changes the fine forks.
function bolt(ctx: Ink, spine: number[], size: number, phase: number) {
  const points = spine.slice(0, 2)
  for (let i = 2; i < spine.length; i += 2) {
    const x = spine[i - 2],
      y = spine[i - 1]
    const dx = spine[i] - x,
      dy = spine[i + 1] - y
    const jitter = (seed(phase + i) - 0.5) * 0.48
    points.push(x + dx * 0.51 + jitter * dy, y + dy * 0.51 - jitter * dx, x + dx, y + dy)
  }
  path(ctx, points, '#265aff48', size * 6)
  path(ctx, points, '#00bfff98', size * 3)
  path(ctx, points, '#43fff6', size * 1.65)
  path(ctx, points, '#f1ffff', size)
}

function thunderbolt(back: Ink, front: Ink, t: number, reduced: boolean, hero: Hero) {
  const phase = reduced ? 0 : Math.floor(t * 16)
  const charge = unit((0.53 - t) / 0.25)
  const width = (0.5 + 0.5 * unit((0.31 - t) / 0.24)) * charge
  if (charge) {
    const x = hero.armed ? hero.x : hero.x + 60 * hero.face
    const y = hero.armed ? hero.y : hero.y - 52
    back.globalAlpha = charge
    glow(back, 47, -169, 123, 220, '#007bffe0')
    glow(back, 0, -41, 179, 102, '#16f6ead4')
    glow(back, 22, 2, 197, 21, '#3cfaff')
    bolt(
      back,
      [120, -480, 95, -310, 38, -232, 70, -241, 13, -167, 48, -180, 20, -130, x, y],
      6 * width,
      phase,
    )
    bolt(back, [38, -232, -43, -207, -30, -198, -88, -161, -72, -132, -129, -91], 2 * width, phase + 9)
    bolt(back, [46, -180, 132, -190, 107, -163, 158, -141, 152, -108, 192, -97], 1.6 * width, phase + 2)
    bolt(back, [20, -130, -58, -99, -49, -75, -103, -49, -91, -37, -140, 1], 3 * width, phase + 14)
    bolt(back, [x, y, 103, -102, 96, -70, 164, -52, 131, -39, 156, 1], 3 * width, phase + 4)
    front.globalAlpha = charge
    bolt(front, [x, y, 78, -42, 54, -36, 73, -5, 140, 4], 2.5 * width, phase)
    bolt(front, [-130, 1, -65, -17, -78, -1, -9, 9, 15, 1, 73, -5], 1.8 * width, phase + 8)
    front.globalAlpha = unit((0.29 - t) / 0.09)
    glow(front, x, y, 61, 61, '#2efef9e6')
    flare(front, x, y, (hero.armed ? 21 : 44) * width, '#f3ffff')
    for (const side of [-1, 1]) flare(front, side * 145, -2, 19 * width, '#b4ffff')
  }
  if (reduced) return
  for (let i = 0; i < 40; i++) {
    const u = unit(t / (0.29 + seed(i) * 0.53))
    if (u === 1) continue
    const dx = (seed(i + 40) - 0.5) * 375,
      dy = -seed(i + 80) * 166
    const x = 34 + dx * ease(u),
      y = -63 + dy * ease(u) + 102 * u * u
    front.globalAlpha = 1 - u * u
    if (i % 5 === 0) flare(front, x, y, 11 * (1 - u), '#cfffff')
    else path(front, [x, y, x - dx * 0.11, y - dy * 0.11], i % 2 ? '#70ffef' : '#f5ffff', 2)
  }
}

function earthquake(back: Ink, front: Ink, t: number, reduced: boolean, hero: Hero) {
  const age = Math.max(0, t - 0.075)
  const spread = ease(age / 0.25)
  const fire = unit((0.61 - age) / 0.4)
  back.globalAlpha = fire
  if (!spread) {
    const x = hero.armed ? hero.x : hero.x + 32 * hero.face
    glow(front, x, hero.armed ? hero.y : hero.y - 94, 46, 43, '#ffb238')
    return
  }
  glow(back, -15, 0, 218 * spread, 76, '#ffa311')
  // Foreshorten the fissures along the street and taper their branches.
  back.globalAlpha = unit((0.97 - age) / 0.36)
  for (let i = 0; i < 13; i++) {
    const a = (i * 2 * Math.PI) / 13
    const x = Math.cos(a) * (171 + 60 * seed(i)) * spread
    const y = Math.sin(a) * (46 + 30 * seed(i + 91)) * spread
    const kink = (seed(i + 27) - 0.5) * 70
    const seam = [
      -15,
      0,
      x * 0.22,
      y * 0.32,
      x * 0.42 + kink,
      y * 0.4 - 5,
      x * 0.57,
      y * 0.66,
      x * 0.75 - kink * 0.25,
      y * 0.67,
      x * 0.85,
      y * 0.91,
      x,
      y,
    ]
    path(back, seam, '#291422', 8)
    path(back, seam, '#973819', 5)
    path(back, seam, '#ff9310', 3 * fire + 0.5)
    if (fire) path(back, seam, '#fff7a6', 1.6 * fire)
    const branch = [seam[6], seam[7], x * 0.76 - 10, y * 1.07, x - kink, y + 11]
    path(back, branch, '#36182a', 3)
    if (fire) path(back, branch, '#ffb935', fire)
  }
  back.globalAlpha = fire
  for (let i = -7; i <= 7; i++) {
    const x = i * 17 * spread
    const h = (42 + seed(i) * 86) * spread * fire ** 2
    path(back, [x - 26, 1, x * 1.53, -h, x + 17, 2], '#ff8e17')
    path(back, [x - 17, 1, x * 1.42, -h * 0.78, x + 11, 2], '#ffdf4f')
  }
  glow(back, 0, -8, 143, 76, '#ffffbf')
  // Dust follows the spreading shock, with a warm rim on the leading edge.
  for (let i = -9; i <= 9; i++) {
    const x = i * 18 * ease(age / 0.43)
    const y = -6 - 11 * seed(i) - 17 * age
    const r = (12 + seed(i + 3) * 19) * spread
    back.globalAlpha = fire * 0.56
    glow(back, x, y, r * 1.5, r, '#ffb559')
    glow(back, x, y - 3, r, r * 0.78, '#ffecad')
  }
  front.globalAlpha = unit(1 - age * 4)
  flare(front, -17, -3, 38, '#fff6b7')
  for (let i = 0; i < (reduced ? 10 : 42); i++) {
    const u = unit(age / (0.38 + seed(i + 5) * 0.46))
    if (u === 1) continue
    const side = i % 2 ? 1 : -1
    const x = side * (24 + 79 * seed(i + 19) + (36 + seed(i + 7) * 117) * u)
    const ground = (seed(i + 3) - 0.5) * 53
    const y = ground - (38 + seed(i) * 101) * 4 * u * (1 - u)
    const r = (2 + 11 * seed(i + 12) ** 2) * ease(age / 0.14)
    const ctx = ground < 0 ? back : front
    ctx.globalAlpha = unit((1 - u) * 6)
    if (!reduced && u < 0.5) {
      path(ctx, [x, y, x - side * 13, y + 17 + 12 * seed(i + 26)], '#ffb83a', 2)
    }
    asphalt(ctx, x, y, r, side * u * (4 + seed(i) * 5))
  }
}

function asphalt(ctx: Ink, x: number, y: number, r: number, angle: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(r / 10, r / 10)
  path(ctx, [-11, -3, -3, -10, 7, -8, 12, 1, 4, 10, -9, 5], '#231522')
  path(ctx, [-9, -3, -2, -8, 6, -6, 2, 2, -7, 4], '#aa6860')
  path(ctx, [-8, -4, -1, -8, 6, -7, 1, -4], '#ffda81')
  path(ctx, [4, 2, 7, -6, 10, 1, 4, 8], '#623a42')
  ctx.restore()
}

function sonicBoom(back: Ink, front: Ink, t: number, reduced: boolean, hero: Hero) {
  const pulse = unit((0.76 - t) / 0.33)
  back.globalAlpha = pulse
  glow(back, 0, -53, 283, 160, '#ad13ffe3')
  glow(back, 0, 0, 244, 23, '#fa55eaed')
  for (const side of [-1, 1]) {
    back.save()
    back.scale(side, 1)
    back.translate(0, -57)
    // A bright oscillating trace and a fading bank of equalizer bars.
    const samples: number[] = []
    const reach = 40 + 940 * t
    for (let x = 8; x < Math.min(reach, VIEW_W); x += 5) {
      const envelope = unit(1 - (reach - x) / 364) * unit((reach - x) / 40)
      const amp = (16 + 41 * seed(x)) * envelope
      const y = Math.sin(x * 0.22 - 31 * t) * amp
      back.globalAlpha = pulse * envelope
      back.fillStyle = '#d653ff'
      back.fillRect(x, -Math.abs(y), 3, Math.abs(y) * 2)
      samples.push(x, y)
    }
    back.globalAlpha = pulse
    path(back, samples, '#9319ff', 7)
    path(back, samples, '#f7a3ff', 2)
    // Each echo sends another pair of curved pressure fronts down the street.
    for (let i = 0; i < 3; i++) {
      const age = t - 0.19 * i
      if (age < 0 || age > 0.64) continue
      const x = 40 + 940 * age
      const h = 29 + 64 * ease(age / 0.17)
      const alpha = unit((0.64 - age) / 0.24) * (1 - 0.19 * i)
      back.globalAlpha = alpha
      glow(back, x - 16, 0, 82, h * 1.25, '#b11bffec')
      for (let j = 0; j < 3; j++) {
        const size = h - j * 14
        const crest = x - j * 23
        const edge = crest - size * 0.65
        back.globalAlpha = alpha * (1 - j * 0.21)
        back.beginPath()
        back.moveTo(edge, -size)
        back.quadraticCurveTo(crest + size * 0.63, 0, edge, size)
        back.quadraticCurveTo(crest + size * 0.23, 0, edge, -size)
        back.fillStyle = '#a418ff'
        back.fill()
        back.beginPath()
        back.moveTo(edge, -size)
        back.quadraticCurveTo(crest + size * 0.63, 0, edge, size)
        back.strokeStyle = '#f568ff'
        back.lineWidth = 7 - j
        back.stroke()
        back.strokeStyle = '#fff0ff'
        back.lineWidth = 3 - j * 0.7
        back.stroke()
      }
    }
    back.restore()
    if (hero.armed && side === -1) continue
    front.globalAlpha = unit((0.37 - t) / 0.14)
    const x = hero.armed ? hero.x : hero.x + side * 34
    const y = hero.armed ? hero.y : hero.y - 53
    glow(front, x, y, 27, 26, '#c236ff')
    flare(front, x, y, 16, '#fff8fe')
  }
  if (reduced) return
  for (let i = 0; i < 34; i++) {
    const u = unit(t / (0.43 + 0.58 * seed(i)))
    if (u === 1) continue
    const side = i % 2 ? 1 : -1
    const x = side * (32 + (99 + 235 * seed(i + 1)) * ease(u))
    const y = -55 - (seed(i + 9) - 0.27) * 185 * ease(u) - 38 * u
    front.globalAlpha = unit(1.3 - u * 1.3)
    if (i % 5) {
      path(front, [x, y, x - side * 19, y + 2], i % 3 ? '#d161ff' : '#ffd2fe', 2)
    } else {
      front.save()
      front.translate(x, y)
      front.rotate(Math.sin(i + u * 5) * 0.34)
      front.fillStyle = '#f8afff'
      front.fillRect(-6, -2, 8, 6)
      front.fillRect(0, -14, 3, 16)
      front.fillRect(3, -13, 6, 4)
      front.fillRect(7, -10, 3, 4)
      front.restore()
    }
  }
}

// Sample opaque columns once per painted pose, so the effect follows anything from a flying wasp
// to the captain lying flat without surrounding the transparent margins of the sprite sheet.
type Edge = { x: number; top: number; bottom: number }

function impactMask(frame: Phaser.Textures.Frame, electric: boolean) {
  const image = document.createElement('canvas')
  const { cutX, cutY, cutWidth: w, cutHeight: h } = frame
  image.width = w
  image.height = h
  const ctx = image.getContext('2d')!
  ctx.drawImage(frame.source.image as CanvasImageSource, cutX, cutY, w, h, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h).data
  const columns: Edge[] = []
  for (let x = 0; x < w; x++) {
    let top = h,
      bottom = 0
    for (let y = 0; y < h; y++) {
      if (pixels[4 * (y * w + x) + 3] < 128) continue
      top = Math.min(top, y)
      bottom = y
    }
    if (bottom - top > 4) columns.push({ x, top, bottom })
  }
  const points = Array.from({ length: 9 }, (_, i) => columns[Math.floor(((i + 0.5) * columns.length) / 9)])
  ctx.globalCompositeOperation = 'source-in'
  const color = ctx.createLinearGradient(0, 0, 0, h)
  color.addColorStop(0, electric ? '#ecfeff' : '#fffbbb')
  color.addColorStop(0.58, electric ? '#78ffff' : '#ff9715')
  color.addColorStop(1, electric ? '#167aff' : '#ff3812')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
  return { image, points }
}

function ignite(back: Ink, front: Ink, points: Edge[], phase: number) {
  const mid = points[4]
  const width = points[8].x - points[0].x
  glow(back, mid.x, (mid.top + mid.bottom) / 2, width * 0.84, 84, '#ff5617dc')
  for (const [i, { x, top, bottom }] of points.entries()) {
    const size = 0.55 + 0.45 * Math.sin((Math.PI * (i + 1)) / 10)
    const flicker = seed(phase + 3 * i)
    const bend = 9 * Math.sin(phase * 0.58 + i)
    flame(back, x, top + 13, 16 + width * 0.1, size * (36 + 38 * flicker), bend)
    if (i % 2) flame(front, x, bottom - 3, 13 + width * 0.05, 15 + (bottom - top) * 0.32 * flicker, -bend)
    const rise = (phase * 5 + Math.floor(seed(i + 2) * 71)) % 71
    front.fillStyle = i % 2 ? '#ff7322' : '#fff288'
    front.fillRect(Math.round(x + bend), top - rise, 2 + (i % 2), 5)
  }
}

function shock(back: Ink, front: Ink, points: Edge[], phase: number) {
  const mid = points[4]
  glow(back, mid.x, (mid.top + mid.bottom) / 2, 85, 83, '#1d77ffdb')
  for (const side of [-1, 1]) {
    const arc: number[] = []
    for (let i = 0; i < points.length; i += 2) {
      const { x, top, bottom } = points[i]
      const gap = 3 + seed(phase + i * 6 + side) * 15
      arc.push(x, side < 0 ? top - gap : bottom + gap * 0.5)
    }
    bolt(front, arc, 1.6, phase + side)
    const p = points[4 + side * 3]
    const x = p.x + side * 19
    const y = (p.top + p.bottom) / 2
    bolt(front, [p.x, p.top, x, y - 8, x - 11 * side, y, x + 6 * side, y + 11, p.x, p.bottom], 1.9, phase)
    flare(front, p.x, p.top, 5 + seed(phase + side) * 9, '#e1ffff')
  }
  const a = points[1 + (phase % 3)],
    b = points[6 + (phase % 2)]
  bolt(
    front,
    [a.x, a.top, mid.x + 5, (mid.top + mid.bottom) / 2, mid.x - 6, mid.bottom - 16, b.x, b.bottom],
    1.5,
    phase,
  )
}

function rubble(back: Ink, front: Ink, x: number, y: number, foe: Enemy, age: number) {
  const t = launchProgress(foe)
  if (!t) return
  const landing = unit((fallProgress(foe) - 0.4) / 0.31)
  for (const ctx of [back, front]) {
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, x, y + sky)
  }
  if (t < 1) {
    back.globalAlpha = Math.sin(Math.PI * t)
    for (let i = 0; i < 8; i++) {
      const dx = foe.face * (26 + seed(i) * 54)
      const dy = 12 + (0.5 - t) * 125
      const offset = -18 - 42 * seed(i + 5)
      path(back, [dx, offset + dy, dx * 0.2, offset], i % 2 ? '#ffc04c' : '#fff7c2', 2)
      const r = 3 + seed(i + 1) * 4
      const h = offset + dy * seed(i + 8) + 60 * t * t
      asphalt(back, dx, h, r, foe.face * age * (10 + i))
    }
  } else if (landing < 1) {
    front.globalAlpha = (1 - landing) * 0.85
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const dx = side * (14 + ease(landing) * (30 + 28 * seed(i)))
        const dy = (3 + 24 * seed(i + 8)) * 4 * landing * (1 - landing)
        glow(front, dx, -dy * 0.55, 20, 14, '#ffc987')
        front.fillStyle = '#fff5bd'
        front.fillRect(Math.round(dx + 4 * side), -Math.round(dy + 5), 3, 3)
      }
    }
  }
  back.restore()
  front.restore()
}
