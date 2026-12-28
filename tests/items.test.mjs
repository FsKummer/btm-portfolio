import assert from 'node:assert/strict'
import test from 'node:test'
import { Combat, combatTime, LANE_BOTTOM, LANE_TOP, VIEW_W, neutral } from '../src/game/core/combat.ts'
import { districts, districtStarts, enemies, fighters, strideLength } from '../src/game/data/cabinet.ts'
import { campaigns, difficulties } from '../src/game/data/difficulty.ts'
import { canWield, crewWeapons, foods, streetItems, weapons, weaponUsers } from '../src/game/data/items.ts'
import { heroGrips, rivalGrips } from '../src/game/data/weaponGrips.ts'
import { enemyPose, fighterPose } from '../src/game/systems/fighterAnimation.ts'

const dt = 1 / 60
function advance(run, frames, input = {}) {
  const controls = { ...neutral, ...input }
  for (let i = 0; i < frames; i++) run.step(dt, controls)
}

function supply(run, content, distance = 55, kind = 'crate') {
  const item = { ...streetItems(0)[0], x: run.player.x + distance, y: run.player.y, kind, content }
  run.items = [item]
  return item
}

function tap(run, controls = { strike: true }) {
  advance(run, 1, controls)
  advance(run, 23)
}

function firstFight() {
  const run = new Combat('fuse')
  for (let i = 0; i < 60 && !run.gate; i++) advance(run, 1, { x: 1 })
  assert.equal(run.foes.length, 2)
  return run
}

test('each district has food and both weapons in reachable lanes, including a meal in each boss arena', () => {
  for (const [stage, district] of districts.entries()) {
    const items = streetItems(stage)
    for (const item of items) {
      assert.ok(item.y >= LANE_TOP && item.y <= LANE_BOTTOM)
      const local = item.x - districtStarts[stage]
      assert.ok(local > 36 && local < district.width - 36)
    }
    for (const kind of ['bat', 'pipe']) assert.ok(items.some((item) => item.content === kind))
    const lastArena = districtStarts[stage] + district.width - VIEW_W
    assert.ok(items.some((item) => item.content in foods && item.x >= lastArena))
  }
})

test('two punches crack then break each container once without adding combo, score or enemy kills', () => {
  for (const kind of ['crate', 'barrel']) {
    const run = new Combat('volt')
    const item = supply(run, 'apple', 53, kind)
    tap(run)
    assert.equal(item.hp, 1)
    tap(run)
    assert.equal(item.hp, 0)
    tap(run)
    assert.deepEqual(
      run
        .drainEffects()
        .filter((e) => e.type === 'smash')
        .map((e) => e.broken),
      [false, true],
    )
    assert.equal(run.combo + run.score, 0)
    assert.equal(run.items.length, 1)
  }
})

test('a miss, a different lane and a punch facing away leave a crate intact', () => {
  const run = new Combat('fuse')
  const crate = supply(run, 'apple', 120)
  tap(run)
  crate.x = run.player.x + 47
  crate.y = LANE_TOP
  tap(run)
  crate.y = run.player.y
  tap(run, { strike: true, x: -1 })
  assert.equal(crate.hp, 2)
  assert.equal(
    run.drainEffects().some((e) => e.type === 'smash'),
    false,
  )
})

test('uppercuts, specials, descending kicks and weapons can break a fresh crate outright', () => {
  for (const move of ['uppercut', 'special', 'kick', 'bat', 'pipe']) {
    const run = new Combat('fuse')
    if (move === 'uppercut') {
      tap(run)
      tap(run)
    }
    if (move in weapons) run.weapon = { kind: move, uses: 2 }
    const crate = supply(run, 'chicken')
    if (move === 'special') tap(run, { special: true })
    else if (move === 'kick') {
      advance(run, 1, { jump: true })
      advance(run, 18)
      advance(run, 1, { strike: true })
      assert.equal(crate.hp, 2)
      advance(run, 35)
    } else tap(run)
    assert.equal(crate.hp, 0, move)
    if (move in weapons) assert.equal(run.weapon.uses, 2)
  }
})

test('food stays at full health, restores only missing HP when grabbed, and cannot be collected twice', () => {
  for (const [content, { hp }] of Object.entries(foods)) {
    for (const missing of [6, 65]) {
      const run = new Combat('brick')
      supply(run, content, 24)
      tap(run, { special: true })
      tap(run)
      assert.equal(run.items.length, 1)
      run.player.hp -= missing
      advance(run, 30)
      assert.equal(run.player.hp, run.player.maxHp - missing)
      tap(run)
      tap(run)
      const healed = Math.min(hp, missing)
      assert.equal(run.player.hp, run.player.maxHp - missing + healed)
      assert.equal(run.items.length, 0)
      assert.deepEqual(
        run
          .drainEffects()
          .filter((e) => e.type === 'pickup')
          .map((e) => e.amount),
        [healed],
      )
    }
  }
})

test('landing, recovering from a hit and changing lanes still require a deliberate grab', () => {
  for (const action of ['jump', 'hurt', 'lane']) {
    const run = new Combat('roxy')
    const item = supply(run, 'pipe', 8)
    item.hp = 0
    if (action === 'hurt') run.player.hurt = combatTime.playerHurt
    if (action === 'lane') item.y = LANE_TOP
    advance(run, 1, { jump: action === 'jump' })
    advance(run, 4, { strike: true })
    assert.equal(run.weapon, undefined)
    advance(run, 55, { y: action === 'lane' ? -1 : 0 })
    assert.equal(run.weapon, undefined)
    tap(run)
    assert.deepEqual(run.weapon, { kind: 'pipe', uses: weapons.pipe.uses })
  }
})

test('all four fighters smash the opening crate, reach down, grab a bat on contact and stand', () => {
  for (const { id } of fighters) {
    const run = new Combat(id)
    for (let frame = 0; frame < 110 && !run.nearbyItem; frame++) advance(run, 1, { x: 1, strike: true })
    assert.equal(run.nearbyItem?.content, 'bat')
    advance(run, 20)
    assert.equal(run.weapon, undefined)
    const poses = new Set()
    for (let frame = 0; frame < 21; frame++) {
      advance(run, 1, { strike: frame === 0 })
      const pose = fighterPose(run)
      assert.equal(pose.texture, id + '-weapon')
      poses.add(pose.frame)
      assert.equal(!!run.weapon, run.crouchTime >= combatTime.grab)
    }
    assert.deepEqual([...poses], [4, 5, 6, 7])
    assert.deepEqual(run.weapon, { kind: 'bat', uses: weapons.bat.uses }, id)
    assert.equal(run.drainEffects().filter((e) => e.type === 'pickup').length, 1)
    advance(run, 25)
    assert.deepEqual(fighterPose(run), { texture: id + '-weapon', frame: 0 })
  }
})

test('holding Strike through a smash stays in the combo until the player releases and taps again', () => {
  const run = new Combat('volt')
  const crate = supply(run, 'bat', 18)
  advance(run, 50, { strike: true })
  assert.equal(run.nearbyItem, crate)
  assert.equal(run.weapon, undefined)
  assert.equal(run.crouchTime, 0)
  assert.ok(run.drainEffects().filter((e) => e.type === 'swing').length >= 3)
  advance(run, 1)
  tap(run)
  assert.equal(run.weapon.kind, 'bat')
  assert.equal(
    run.drainEffects().some((e) => e.type === 'swing'),
    false,
  )
})

test('Jump + Strike kicks over an item and ordinary punches ignore unusable drops', () => {
  const run = new Combat('roxy')
  const item = looseWeapon(run, 'pipe', 12, 2)
  advance(run, 1, { jump: true, strike: true })
  advance(run, 10)
  assert.ok(run.jumpHeight > 0 && run.kickAge > 0)
  advance(run, 55)
  assert.equal(run.nearbyItem, item)
  assert.equal(run.weapon, undefined)
  run.weapon = { kind: 'pipe', uses: 4 }
  advance(run, 1, { strike: true })
  assert.equal(run.swingWeapon, 'pipe')
  assert.equal(run.crouchTime, 0)
  assert.equal(run.items[0], item)
})

test('a tap while a special finishes collects the exposed item without throwing a punch', () => {
  const run = new Combat('brick')
  const crate = supply(run, 'burger', 23)
  run.player.hp -= 30
  advance(run, 1, { special: true })
  assert.equal(run.nearbyItem, crate)
  advance(run, 1, { strike: true })
  advance(run, 48)
  assert.equal(run.player.hp, run.player.maxHp - 6)
  assert.equal(run.crouchTime, 0)
  assert.equal(run.items.length, 0)
  assert.equal(
    run.drainEffects().some((e) => e.type === 'swing'),
    false,
  )
})

test('bat and pipe reach beyond a jab, spend one use per connected swing, and return to fists after the last hit', () => {
  for (const [kind, spec] of Object.entries(weapons)) {
    const run = firstFight()
    run.items = []
    run.weapon = { kind, uses: 2 }
    tap(run)
    assert.equal(run.weapon.uses, 2)
    for (const foe of run.foes) {
      Object.assign(foe, { x: run.player.x + spec.reach - 5, y: run.player.y, cooldown: 1, hp: 100 })
    }
    advance(run, 1, { strike: true })
    assert.deepEqual(fighterPose(run), { texture: 'fuse-weapon', frame: 1 })
    advance(run, 7)
    assert.deepEqual(fighterPose(run), { texture: 'fuse-weapon', frame: 2 })
    assert.equal(run.weapon.uses, 1)
    for (const foe of run.foes) assert.equal(foe.hp, 100 - Math.round(run.fighter.damage * spec.power))
    advance(run, 20)
    for (const foe of run.foes) foe.x = run.player.x + 53
    advance(run, 1, { strike: true })
    advance(run, 7)
    assert.equal(run.weapon, undefined)
    assert.equal(fighterPose(run).texture, 'fuse-weapon')
    assert.equal(run.drainEffects().filter((e) => e.type === 'worn').length, 1)
    advance(run, 20)
    advance(run, 1, { strike: true })
    assert.equal(run.attackStep, 1)
    assert.equal(run.swingWeapon, undefined)
    assert.equal(fighterPose(run).texture, 'fuse-moves')
  }
})

test('supplies refresh on district entry and a continue restores the weapon held at that checkpoint', () => {
  const run = new Combat('volt', 'hard')
  run.wave = run.district.waves.length
  run.camera = run.district.width - VIEW_W
  run.player.x = run.district.width - 33
  run.weapon = { kind: 'bat', uses: 3 }
  run.items = []
  advance(run, 1, { x: 1 })
  advance(run, 50)
  assert.equal(run.stage, 1)
  assert.deepEqual(run.items, streetItems(1))
  assert.equal(run.weapon.uses, 3)
  run.items[0].hp = 0
  run.weapon = { kind: 'pipe', uses: 1 }
  run.player.hp = 1
  advance(run, 30, { x: 1 })
  advance(run, 500)
  assert.equal(run.reason, 'Fighter down')
  run.retry()
  assert.deepEqual(run.items, streetItems(1))
  assert.deepEqual(run.weapon, { kind: 'bat', uses: 3 })
  run.remaining = dt
  run.step(dt, neutral)
  run.retry()
  assert.equal(run.weapon, undefined)
  assert.deepEqual(run.items, streetItems(0))
})

test('pressing Strike by two drops grabs only the nearest, then holding it resumes attacks', () => {
  const run = new Combat('brick')
  const x = run.player.x
  const pipe = supply(run, 'pipe', 32)
  pipe.hp = 0
  run.items.push({ ...pipe, content: 'bat', x: x - 10 }, { ...pipe, content: 'apple', x })
  assert.equal(run.nearbyItem.content, 'bat')
  advance(run, 13, { x: 1, strike: true })
  assert.equal(run.player.x, x)
  assert.equal(run.player.face, -1)
  assert.equal(fighterPose(run).frame, 6)
  assert.equal(run.weapon.kind, 'bat')
  assert.equal(run.items.length, 2)
  assert.equal(run.swingTime, 0)
  advance(run, 12, { strike: true })
  assert.equal(run.crouchTime, 0)
  assert.ok(run.swingTime > 0)
  assert.equal(run.weapon.kind, 'bat')
  assert.equal(run.nearbyItem, pipe)
  advance(run, 20)
  tap(run)
  assert.equal(run.weapon.kind, 'pipe')
  assert.equal(run.items.length, 1)
  assert.equal(run.nearbyItem, undefined)
})

test('crews include both weapons, reserve them for human rivals and arm more enemies on higher tiers', () => {
  const carriers = new Set()
  let count = 0
  for (const level of difficulties) {
    const gear = []
    for (const [stage, district] of campaigns[level].entries()) {
      for (const [index, wave] of district.waves.entries()) {
        for (const backup of [false, true]) {
          const crew = backup ? wave.backup : wave.foes
          if (!crew) continue
          const loadout = crewWeapons(crew, stage, index + 1, backup, level)
          loadout.forEach((weapon, i) => {
            assert.ok(canWield(crew[i]))
            carriers.add(crew[i])
            gear.push(weapon)
          })
        }
      }
    }
    assert.deepEqual(new Set(gear), new Set(['bat', 'pipe']))
    assert.ok(gear.length > count)
    count = gear.length
  }
  assert.deepEqual(carriers, new Set(weaponUsers))
})

function firstRival(weapon = 'bat') {
  const run = firstFight()
  assert.equal(run.foes[0].weapon, undefined)
  const rival = run.foes[1]
  assert.equal(rival.weapon, 'bat')
  run.foes = [rival]
  run.items = []
  Object.assign(rival, { weapon, cooldown: 0, x: run.player.x + 79, y: run.player.y })
  return { run, rival }
}

test('armed rivals telegraph a longer range strike that can be dodged and leaves them open', () => {
  for (const [weapon, spec] of Object.entries(weapons)) {
    for (const dodge of [true, false]) {
      const { run, rival } = firstRival(weapon)
      advance(run, 1)
      assert.ok(rival.windup > 0)
      assert.deepEqual(enemyPose(rival, 0), { texture: 'rex-weapon', frame: 1 })
      const frames = Math.ceil(rival.windup / dt)
      advance(run, frames - 1, { y: dodge ? -1 : 0 })
      assert.equal(run.player.hp, run.player.maxHp)
      advance(run, 1)
      assert.equal(enemyPose(rival, 0).frame, 2)
      const damage = dodge ? 0 : enemies.rex.damage + spec.bonus
      assert.equal(run.player.hp, run.player.maxHp - damage)
      advance(run, 12)
      assert.equal(enemyPose(rival, 0).frame, 3)
      advance(run, 36)
      assert.ok(Math.abs(rival.x - run.player.x) < 73 && rival.cooldown > 0)
    }
  }
})

test('a hit before the hand reaches the pavement cancels the pickup', () => {
  const { run, rival } = firstRival()
  const item = supply(run, 'pipe', 5)
  item.hp = 0
  rival.windup = 0.09
  advance(run, 4, { strike: true })
  assert.ok(run.crouchTime > 0)
  advance(run, 24, { strike: true })
  assert.ok(run.player.hp < run.player.maxHp)
  assert.equal(run.crouchTime, 0)
  assert.equal(run.weapon, undefined)
  assert.equal(run.items[0], item)
  advance(run, 1)
  tap(run)
  assert.equal(run.weapon.kind, 'pipe')
})

test('a knockdown disarms a surviving rival once and the player can take and use the weapon', () => {
  for (const weapon of ['bat', 'pipe']) {
    const { run, rival } = firstRival(weapon)
    rival.x = run.player.x + 39
    tap(run)
    assert.equal(rival.weapon, weapon)
    assert.equal(run.items.length, 0)
    advance(run, 1, { jump: true, strike: true })
    advance(run, 49)
    assert.ok(rival.down && rival.hp > 0)
    assert.equal(rival.weapon, undefined)
    assert.equal(run.items.length, 1)
    assert.equal(run.items[0].content, weapon)
    assert.equal(run.weapon, undefined)
    advance(run, 12, { x: 1 })
    assert.equal(run.nearbyItem, run.items[0])
    tap(run)
    assert.deepEqual(run.weapon, { kind: weapon, uses: weapons[weapon].uses })
    assert.equal(run.items.length, 0)
    assert.equal(rival.down, 0)
    assert.equal(rival.weapon, undefined)
    tap(run)
    assert.equal(run.weapon.uses, weapons[weapon].uses - 1)
    assert.equal(rival.hp, 0)
    assert.equal(run.items.length, 0)
  }
})

test('a finishing punch plays one uppercut, one knockout and a separate weapon drop', () => {
  for (const kind of ['bat', 'pipe']) {
    const { run, rival } = firstRival(kind)
    Object.assign(rival, { x: run.player.x + 42, y: run.player.y, hp: run.fighter.damage * 3, cooldown: 3 })
    run.drainEffects()
    advance(run, 44, { strike: true })
    const sounds = run.drainEffects().map((e) => (e.type === 'hit' ? e.impact : e.type))
    assert.deepEqual(sounds.filter((s) => s !== 'swing'), ['punch', 'cross', 'heavy', kind + 'Drop', 'ko'])
    assert.equal(rival.hp, 0)
  }
})

test('a direct knockout drops exactly one weapon inside the arena and the drop survives the wave', () => {
  const { run, rival } = firstRival('pipe')
  run.player.x = VIEW_W - 56
  Object.assign(rival, { x: VIEW_W - 18, y: LANE_BOTTOM, hp: 1 })
  run.player.y = LANE_BOTTOM
  tap(run)
  advance(run, 45)
  assert.equal(run.foes.length, 0)
  assert.equal(run.gate, false)
  assert.equal(run.items.length, 1)
  assert.equal(run.nearbyItem.content, 'pipe')
  assert.ok(run.nearbyItem.y <= LANE_BOTTOM)
  tap(run)
  assert.equal(run.weapon.kind, 'pipe')
})

function looseWeapon(run, content, distance, uses) {
  return Object.assign(supply(run, content, distance), { kind: 'drop', hp: 0, uses })
}

test('unarmed rivals change lanes, crouch, lift a loose weapon and use it on their next attack', () => {
  for (const kind of weaponUsers) {
    const { run, rival } = firstRival()
    Object.assign(rival, { kind, weapon: undefined })
    const item = looseWeapon(run, 'pipe', 134, 3)
    item.y -= 28
    run.items.unshift({ ...item, kind: 'crate', hp: 2 }, { ...item, content: 'burger' })
    advance(run, 1)
    assert.equal(rival.pickupTarget, item)
    assert.ok(rival.y < run.player.y && rival.face === 1)
    const poses = new Set()
    for (let i = 0; i < 120 && (rival.pickupTarget || rival.pickupTime); i++) {
      advance(run, 1)
      if (!rival.pickupTime) continue
      const pose = enemyPose(rival, 0)
      assert.equal(pose.texture, kind + '-weapon')
      poses.add(pose.frame)
      assert.equal(!!rival.weapon, rival.pickupTime >= combatTime.enemyGrab)
      assert.equal(rival.windup, 0)
    }
    assert.deepEqual([...poses], [8, 9, 10])
    assert.equal(rival.weapon, 'pipe')
    assert.equal(rival.weaponUses, 3)
    assert.deepEqual(
      run.items.map((i) => i.content),
      ['pipe', 'burger'],
    )
    for (let i = 0; i < 240 && run.player.hp === run.player.maxHp; i++) advance(run, 1)
    assert.equal(run.player.hp, run.player.maxHp - enemies[kind].damage - weapons.pipe.bonus)
    assert.equal(rival.weaponUses, 2)
    assert.equal(run.drainEffects().filter((e) => e.type === 'pickupEnemy').length, 1)
  }
})

test('only one eligible rival pursues a drop and a punch interrupts the grab', () => {
  const { run, rival } = firstRival()
  Object.assign(rival, { weapon: undefined, x: run.player.x + 47 })
  const bat = looseWeapon(run, 'bat', 42, 2)
  const other = { ...rival, id: 10, x: rival.x + 100 }
  const hound = { ...rival, id: 11, x: bat.x, kind: 'hound', cooldown: 2 }
  run.foes.unshift(other, hound)
  advance(run, 3)
  assert.equal(other.pickupTarget, undefined)
  assert.equal(hound.pickupTarget, undefined)
  assert.ok(rival.pickupTime > 0)
  advance(run, 6, { strike: true })
  assert.ok(rival.hurt > 0)
  assert.equal(rival.pickupTarget, undefined)
  assert.equal(rival.pickupTime, 0)
  assert.equal(rival.weapon, undefined)
  assert.equal(run.items[0], bat)
  assert.equal(run.nearbyItem, undefined)
})

test('the first hand to reach a contested weapon wins and the next drop stays put', () => {
  for (const headStart of [1, 7]) {
    const { run, rival } = firstRival()
    Object.assign(rival, { weapon: undefined, x: run.player.x + 47 })
    const item = looseWeapon(run, 'bat', 24, 2)
    const food = { ...item, content: 'apple' }
    run.items.push(food)
    advance(run, headStart)
    assert.ok(rival.pickupTime > 0)
    tap(run)
    assert.deepEqual(run.items, [food])
    if (headStart === 1) {
      assert.deepEqual(run.weapon, { kind: 'bat', uses: 2 })
      assert.equal(rival.weapon, undefined)
      assert.equal(rival.pickupTime, 0)
    } else {
      assert.equal(run.weapon, undefined)
      assert.equal(rival.weapon, 'bat')
      assert.equal(rival.weaponUses, 2)
    }
  }
})

function knockDownHero(x, face) {
  const { run, rival } = firstRival()
  run.player.x = x
  run.weapon = { kind: 'pipe', uses: 3 }
  Object.assign(rival, {
    kind: 'bruiser',
    weapon: undefined,
    x: x + face * 40,
    face: -face,
    turns: 3,
    windup: dt,
  })
  advance(run, 1)
  assert.ok(run.knockedDown)
  assert.equal(run.weapon, undefined)
  assert.equal(run.items.length, 1)
  assert.equal(run.items[0].uses, 3)
  return { run, rival }
}

test('a knockdown leaves a worn weapon within reach, even against either wall, until a deliberate grab', () => {
  for (const [x, face] of [
    [200, 1],
    [200, -1],
    [18, 1],
    [VIEW_W - 18, -1],
  ]) {
    const { run, rival } = knockDownHero(x, face)
    advance(run, 52, { strike: true })
    assert.equal(run.knockedDown, false)
    assert.equal(run.weapon, undefined)
    assert.equal(run.nearbyItem?.content, 'pipe')
    assert.equal(rival.pickupTarget, undefined)
    advance(run, 1)
    tap(run)
    assert.deepEqual(run.weapon, { kind: 'pipe', uses: 3 })
    assert.equal(run.items.length, 0)
  }
})

test('a rival can take the dropped player weapon, use it and lose it again with the wear intact', () => {
  const { run, rival } = knockDownHero(200, 1)
  for (let i = 0; i < 160 && !rival.weapon; i++) advance(run, 1)
  assert.equal(rival.weapon, 'pipe')
  assert.equal(rival.weaponUses, 3)
  assert.equal(run.items.length, 0)
  for (let i = 0; i < 200 && rival.weaponUses === 3; i++) advance(run, 1)
  assert.equal(rival.weaponUses, 2)
  advance(run, 15)
  advance(run, 1, { jump: true, strike: true })
  advance(run, 54)
  assert.equal(rival.weapon, undefined)
  assert.equal(run.items[0].uses, 2)
  advance(run, 13, { x: 1 })
  tap(run)
  assert.deepEqual(run.weapon, { kind: 'pipe', uses: 2 })
})

test('an ordinary hit leaves the player armed, and a rival’s final hit breaks the weapon once', () => {
  const { run, rival } = firstRival()
  run.weapon = { kind: 'pipe', uses: 2 }
  rival.weaponUses = 1
  advance(run, 1)
  advance(run, Math.ceil(rival.windup / dt))
  assert.ok(run.player.hurt)
  assert.deepEqual(fighterPose(run), { texture: 'fuse-weapon', frame: 15 })
  assert.equal(run.weapon.uses, 2)
  assert.equal(rival.weaponUses, 0)
  assert.equal(enemyPose(rival, 0).frame, 2)
  advance(run, 25)
  assert.equal(rival.weapon, undefined)
  assert.equal(run.items.length, 0)
  assert.equal(run.drainEffects().filter((e) => e.type === 'worn').length, 1)
})

test('every armed hero keeps a grip through a full stride, jump, kick and landing', () => {
  for (const { id } of fighters) {
    const run = new Combat(id)
    run.weapon = { kind: 'bat', uses: 4 }
    const frames = new Set()
    const strideFrames = Math.ceil(strideLength[id] / (run.fighter.pace * dt))
    for (let i = -strideFrames; i < 54; i++) {
      advance(run, 1, { x: i < 0 ? 1 : 0, jump: i === 0, strike: i === 19 })
      const { texture, frame } = fighterPose(run)
      assert.equal(texture, id + '-weapon')
      assert.ok(heroGrips[id][frame].every(Number.isFinite))
      frames.add(frame)
    }
    for (const frame of [0, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18])
      assert.ok(frames.has(frame), id + ' ' + frame)
  }
  for (const kind of weaponUsers) assert.equal(rivalGrips[kind].length, 11)
})

test('throwing without a weapon does nothing and holding Throw never launches a later pickup', () => {
  const run = new Combat('volt')
  looseWeapon(run, 'bat', 12, 3)
  advance(run, 5, { throw: true })
  assert.equal(run.throwTime, 0)
  assert.equal(run.crouchTime, 0)
  advance(run, 1, { throw: true, strike: true })
  advance(run, 40, { throw: true })
  assert.deepEqual(run.weapon, { kind: 'bat', uses: 3 })
  assert.equal(run.thrown.length, 0)
  assert.equal(run.swingTime, 0)
})

test('the throw winds up in hand, releases once and knocks down only the first standing enemy in the lane', () => {
  for (const [kind, face] of [
    ['bat', 1],
    ['pipe', -1],
  ]) {
    const { run, rival } = firstRival()
    const p = run.player
    p.x = 320
    p.face = -face
    run.weapon = { kind, uses: 1 }
    Object.assign(rival, { x: p.x + face * 183, weapon: undefined, action: 2 })
    const behind = { ...rival, id: 10, x: p.x - face * 60 }
    const far = { ...rival, id: 11, x: rival.x + face * 8 }
    const otherLane = { ...rival, id: 12, x: p.x + face * 96, y: LANE_TOP }
    const prone = { ...rival, id: 13, x: p.x + face * 76, down: 1 }
    run.foes = [behind, far, otherLane, prone, rival]
    advance(run, 1, { x: face, throw: true })
    assert.deepEqual(fighterPose(run), { texture: 'fuse-weapon', frame: 1 })
    assert.equal(p.face, face)
    advance(run, 4)
    assert.equal(run.weapon.kind, kind)
    assert.equal(run.thrown.length, 0)
    advance(run, 3)
    assert.equal(run.weapon, undefined)
    assert.equal(fighterPose(run).frame, 2)
    assert.equal(run.thrown.length, 1)
    const shot = run.thrown[0]
    assert.ok(shot.height > 0 && !shot.deflected)
    assert.equal(run.items.length, 0)
    advance(run, 4)
    assert.equal(fighterPose(run).frame, 3)
    advance(run, 9)
    assert.ok(shot.deflected)
    assert.ok(rival.down && rival.hp > 0 && rival.hp < rival.maxHp)
    assert.equal(rival.action, 0)
    for (const foe of [behind, far, otherLane, prone]) assert.equal(foe.hp, foe.maxHp)
    assert.equal(run.items.length, 0)
    advance(run, 21)
    assert.equal(run.thrown.length, 0)
    assert.equal(run.items.length, 1)
    const drop = run.items[0]
    assert.equal(drop.kind, 'drop')
    assert.equal(drop.content, kind)
    assert.equal(drop.uses, 1)
    assert.equal(run.drainEffects().filter((e) => e.type === 'hit' && e.impact === kind).length, 1)
    for (let i = 0; i < 50 && !run.nearbyItem; i++) advance(run, 1, { x: face })
    assert.equal(run.nearbyItem, drop)
    tap(run)
    assert.deepEqual(run.weapon, { kind, uses: 1 })
  }
})

test('a point-blank throw disarms an armed target and leaves both weapons recoverable, even on a knockout', () => {
  for (const lethal of [false, true]) {
    const { run, rival } = firstRival('pipe')
    run.weapon = { kind: 'bat', uses: 3 }
    Object.assign(rival, { weaponUses: 2, x: run.player.x + 23, hp: lethal ? 1 : rival.hp, windup: 0.25 })
    advance(run, 1, { throw: true })
    advance(run, 30)
    assert.equal(rival.weapon, undefined)
    assert.equal(rival.hp === 0, lethal)
    assert.equal(rival.windup, 0)
    assert.ok(rival.down > 0)
    assert.deepEqual(
      run.items.map((i) => [i.content, i.uses]),
      [
        ['pipe', 2],
        ['bat', 3],
      ],
    )
    assert.equal(run.player.hp, run.player.maxHp)
    assert.equal(run.thrown.length, 0)
  }
})

test('an enemy can recover the thrown pipe when it gets up and attack with it', () => {
  const { run, rival } = firstRival()
  rival.weapon = undefined
  run.weapon = { kind: 'pipe', uses: 3 }
  advance(run, 1, { throw: true })
  advance(run, 30)
  assert.ok(rival.down > 0)
  assert.equal(run.nearbyItem?.content, 'pipe')
  for (let i = 0; i < 150 && !rival.weapon; i++) advance(run, 1)
  assert.equal(rival.weapon, 'pipe')
  assert.equal(rival.weaponUses, 3)
  assert.equal(run.items.length, 0)
  for (let i = 0; i < 210 && run.player.hp === run.player.maxHp; i++) advance(run, 1)
  assert.equal(rival.weaponUses, 2)
})

test('misses land inside the street at either edge and across an open lane', () => {
  for (const [x, face] of [
    [16, -1],
    [VIEW_W - 16, 1],
    [80, 1],
  ]) {
    const run = new Combat('roxy')
    run.items = []
    run.player.x = x
    run.player.face = face
    run.weapon = { kind: 'bat', uses: 4 }
    advance(run, 66, { throw: true })
    assert.equal(run.weapon, undefined)
    assert.equal(run.thrown.length, 0)
    assert.equal(run.items.length, 1)
    const [drop] = run.items
    assert.equal(drop.uses, 4)
    assert.equal(drop.y, run.player.y)
    assert.ok(drop.x >= 34 && drop.x <= VIEW_W - 34)
    if (x === 80) assert.ok(drop.x > x + 300)
  }
})

test('damage before release cancels a throw, while damage in flight cannot create a duplicate', () => {
  for (const interrupted of [true, false]) {
    const { run, rival } = firstRival()
    run.weapon = { kind: 'pipe', uses: 2 }
    Object.assign(rival, { kind: 'bruiser', turns: 3, windup: interrupted ? 0.05 : 0.16 })
    // Throw away from the attacker so the heavy hit is guaranteed to land.
    advance(run, 1, { throw: true, x: -1 })
    advance(run, 36)
    assert.ok(run.knockedDown)
    assert.equal(run.weapon, undefined)
    assert.equal(run.throwTime, 0)
    assert.equal(run.items.length + run.thrown.length, 1)
    assert.equal(run.items[0]?.uses, 2)
    assert.equal(
      run.drainEffects().some((e) => e.type === 'land'),
      !interrupted,
    )
  }
})

function lineUpThrow(kind = 'rex', weapon = 'bat', face = -1) {
  const { run, rival } = firstRival(weapon)
  run.player.x = 320
  Object.assign(rival, {
    kind,
    hp: enemies[kind].hp,
    maxHp: enemies[kind].hp,
    weaponUses: 2,
    x: run.player.x - face * 270,
  })
  for (let i = 0; i < 80 && !rival.windup; i++) advance(run, 1)
  assert.equal(rival.shot, 'weapon')
  assert.equal(rival.face, face)
  assert.ok(rival.windup > 0.6)
  assert.deepEqual(enemyPose(rival, 0), { texture: kind + '-weapon', frame: 1 })
  return { run, rival }
}

test('armed rivals throw in either direction, knock the player down once and leave both weapons intact', () => {
  for (const kind of weaponUsers) {
    for (const [weapon, face] of [
      ['bat', -1],
      ['pipe', 1],
    ]) {
      const { run, rival } = lineUpThrow(kind, weapon, face)
      const held = weapon === 'bat' ? 'pipe' : 'bat'
      run.weapon = { kind: held, uses: 1 }
      const frames = Math.ceil(rival.windup / dt)
      advance(run, frames - 1)
      assert.equal(rival.weapon, weapon)
      assert.equal(run.thrown.length, 0)
      advance(run, 1)
      assert.equal(rival.weapon, undefined)
      assert.equal(rival.weaponUses, undefined)
      assert.deepEqual(enemyPose(rival, 0), { texture: kind + '-weapon', frame: 2 })
      assert.equal(run.thrown.length, 1)
      assert.equal(run.thrown[0].thrower, kind)
      assert.equal(run.player.hp, run.player.maxHp)
      assert.equal(run.items.length, 0)
      for (let i = 0; i < 30 && !run.knockedDown; i++) advance(run, 1)
      assert.ok(run.knockedDown && run.thrown[0].deflected)
      assert.equal(run.player.face, -face)
      assert.equal(run.player.hp, run.player.maxHp - enemies[kind].damage - weapons[weapon].bonus)
      assert.equal(run.weapon, undefined)
      assert.equal(run.items.length, 1)
      advance(run, 30)
      assert.equal(run.thrown.length, 0)
      assert.deepEqual(
        run.items.map((i) => [i.content, i.uses]),
        [
          [held, 1],
          [weapon, 2],
        ],
      )
      assert.equal(run.drainEffects().filter((e) => e.type === 'hurt').length, 1)
      assert.equal(run.score, 0)
    }
  }
})

test('a throw sticks to its lane, misses a dodge and passes allies without spending a use', () => {
  for (const dodge of ['sidestep', 'jump', 'special']) {
    const { run, rival } = lineUpThrow('bruiser', 'pipe')
    // Stand between the thrower and the hero, just beyond the hero's special.
    const ally = { ...rival, id: 99, x: run.player.x + 150, weapon: undefined, windup: 0, action: 2 }
    run.foes.push(ally)
    const lane = rival.y
    advance(run, Math.ceil(rival.windup / dt), { y: dodge === 'sidestep' ? -1 : 0 })
    assert.equal(run.thrown[0].y, lane)
    advance(run, 1, { jump: dodge === 'jump', special: dodge === 'special' })
    advance(run, 44)
    assert.equal(run.player.hp, run.player.maxHp, dodge)
    assert.equal(run.knockedDown, false)
    assert.equal(ally.hp, ally.maxHp)
    assert.equal(run.thrown.length, 0)
    assert.equal(run.items.length, 1)
    assert.equal(run.items[0].y, lane)
    assert.ok(run.items[0].x < run.player.x)
    assert.equal(run.items[0].uses, 2)
  }
})

test('a counterthrow interrupts the windup but cannot recall an enemy weapon already in flight', () => {
  for (const early of [true, false]) {
    const { run, rival } = lineUpThrow()
    run.weapon = { kind: 'pipe', uses: 3 }
    if (!early) advance(run, Math.ceil((rival.windup - 0.18) / dt))
    advance(run, 1, { throw: true })
    advance(run, 54)
    assert.ok(rival.down > 0)
    assert.equal(rival.weapon, undefined)
    assert.equal(run.knockedDown, !early)
    assert.equal(run.thrown.length, 0)
    assert.deepEqual(run.items.map((i) => [i.content, i.uses]).sort(), [
      ['bat', 2],
      ['pipe', 3],
    ])
  }
})

test('either side can take the bat after REX throws it in the opening fight', () => {
  for (const grab of [true, false]) {
    const run = firstFight()
    run.foes[1].weaponUses = 3
    for (let i = 0; i < 190 && !run.knockedDown; i++) advance(run, 1)
    assert.ok(run.knockedDown)
    if (grab) {
      for (let i = 0; i < 100 && !run.nearbyItem; i++) advance(run, 1, { x: 1 })
      assert.equal(run.nearbyItem?.content, 'bat')
      tap(run)
      assert.deepEqual(run.weapon, { kind: 'bat', uses: 3 })
    } else {
      advance(run, 130)
      assert.equal(run.foes[0].weapon, 'bat')
      assert.equal(run.foes[0].weaponUses, 3)
    }
    assert.ok(run.items.every((item) => item.hp > 0))
  }
})

test('a rival can pick up a worn pipe and throw it after a retreating player', () => {
  const { run, rival } = firstRival()
  run.player.x = 300
  Object.assign(rival, { weapon: undefined, x: run.player.x + 130 })
  looseWeapon(run, 'pipe', 135, 1)
  advance(run, 30)
  assert.equal(rival.weapon, 'pipe')
  for (let i = 0; i < 100 && !rival.windup; i++) advance(run, 1, { x: -1 })
  assert.equal(rival.shot, 'weapon')
  advance(run, Math.ceil(rival.windup / dt))
  assert.equal(run.thrown[0].uses, 1)
  advance(run, 42)
  assert.ok(run.knockedDown)
  assert.equal(run.items.length, 1)
  assert.equal(run.items[0].content, 'pipe')
  assert.equal(run.items[0].uses, 1)
})

test('a lethal throw still lands before game over and a continue clears the drop', () => {
  const { run, rival } = lineUpThrow()
  run.player.hp = 1
  advance(run, Math.ceil(rival.windup / dt) + 55)
  assert.equal(run.outcome, 'lost')
  assert.equal(run.thrown.length, 0)
  assert.equal(run.items.length, 1)
  assert.equal(run.items[0].content, 'bat')
  run.retry()
  assert.deepEqual(run.items, streetItems(0))
  assert.equal(run.knockedDown, false)
})
