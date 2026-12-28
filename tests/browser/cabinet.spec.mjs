import { postRun } from './post-run.mjs'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { enemies, fighters, portfolio } from '../../src/game/data/cabinet.ts'
import { languageNames, messages } from '../../src/game/i18n/index.ts'
import { heroGrips, rivalGrips } from '../../src/game/data/weaponGrips.ts'
import { observeAudio } from './observe-audio.mjs'

async function checkCvDownload(page, language) {
  const file = language === 'en' ? 'Felipe_Kummer_CV_2026_v2.pdf' : `Felipe_Kummer_CV_2026_v2_${language}.pdf`
  const link = page.getByRole('link', { name: messages[language].story.download })
  await expect(link).toHaveAttribute('href', '/assets/docs/' + file)
  await expect(link).toHaveAttribute('download', '')
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  expect(download.suggestedFilename()).toBe(file)
  const bytes = await readFile(await download.path())
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  const original = await readFile(new URL('../../public/assets/docs/' + file, import.meta.url))
  expect(bytes.equals(original)).toBe(true)
}

// Keep physical controller events from advancing scenes during keyboard and touch runs.
test.beforeEach(async ({ page }, info) => {
  await page.addInitScript((withPad) => {
    window.testPads = []
    Object.defineProperty(navigator, 'getGamepads', { value: () => window.testPads })
    if (!withPad) return
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    window.arcadeTestPad = {
      index: 0,
      id: 'Sony Interactive Entertainment DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      mapping: 'standard',
      connected: true,
      axes: [0, 0],
      buttons,
    }
    window.rumbles = []
    window.rumbleResets = 0
    window.arcadeTestPad.vibrationActuator = {
      effects: ['dual-rumble'],
      async playEffect(type, options) {
        window.rumbles.push({ type, ...options })
        return 'complete'
      },
      async reset() {
        window.rumbleResets++
        return 'complete'
      },
    }
    window.testPads.push(window.arcadeTestPad)
  }, info.project.name === 'gamepad')
})

function setPad(page, buttons, right = false) {
  return page.evaluate(
    ({ buttons, right }) => {
      window.arcadeTestPad.axes[0] = Number(right)
      window.arcadeTestPad.buttons.forEach((b, i) => {
        b.pressed = b.touched = buttons.includes(i)
        b.value = Number(b.pressed)
      })
    },
    { buttons, right },
  )
}
async function padPress(page, button) {
  // The cabinet polls once per frame, including while the title art is loading.
  const poll = () =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await setPad(page, [button])
  await poll()
  await setPad(page, [])
  await poll()
}
async function touchDriver(page) {
  const cdp = await page.context().newCDPSession(page)
  const center = async (selector, fraction = 0.5) => {
    const box = await page.locator(selector).boundingBox()
    return { x: box.x + box.width * fraction, y: box.y + box.height / 2 }
  }
  const pad = await center('.direction-pad', 0.85)
  const attack = await center('.action-strike'),
    jump = await center('.action-jump'),
    special = await center('.action-special'),
    toss = await center('.action-throw')
  let live = new Map()
  return async (right, leap, burst, hit = true, throwing = false) => {
    const next = new Map()
    if (right) next.set(1, pad)
    if (hit) next.set(2, attack)
    if (leap) next.set(3, jump)
    if (burst) next.set(4, special)
    if (throwing) next.set(5, toss)
    const points = (m) => [...m].map(([id, point]) => ({ id, ...point }))
    for (const id of live.keys()) {
      if (!next.has(id)) {
        const point = live.get(id)
        live.delete(id)
        // Chromium releases the listed contact. The other fingers keep holding the pad and HIT.
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id, ...point }] })
      }
    }
    for (const [id, p] of next) {
      if (!live.has(id)) {
        live.set(id, p)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(live) })
      }
    }
    live = next
  }
}

async function checkWalkArtwork(page, fighter) {
  const result = await page.evaluate(async (id) => {
    const sheet = new Image()
    sheet.src = '/assets/sprites/' + id.toLowerCase() + '-walk.webp'
    await sheet.decode()
    const canvas = document.createElement('canvas')
    canvas.width = sheet.naturalWidth
    canvas.height = sheet.naturalHeight
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(sheet, 0, 0)
    const columns = canvas.width / 192
    // In the open-stride drawings, both boots must reach the lowest seven sprite pixels.
    // In the passing drawings the boots visually overlap.
    const counts = [0, 1, 2, 5, 6, 7, 8, 11].map((frame) => {
      const x = (frame % columns) * 192
      const y = Math.floor(frame / columns) * 144 + 135
      const strip = ctx.getImageData(x, y, 192, 7).data
      const filled = Array.from({ length: 192 }, (_, col) => {
        for (let row = 0; row < 7; row++) {
          if (strip[(row * 192 + col) * 4 + 3] > 128) return '#'
        }
        return ' '
      }).join('')
      return (filled.match(/#{3,}/g) ?? []).length
    })
    return { frames: (columns * canvas.height) / 144, counts }
  }, fighter)
  expect(result).toEqual({ frames: 12, counts: Array(8).fill(2) })
}

async function watchDistrictExits(page) {
  await page.evaluate(() => {
    const canvas = document.querySelector('.game-canvas canvas')
    const ctx = canvas.getContext('2d')
    window.coveredExits = []
    let departing = ''
    function frame() {
      if (!canvas.isConnected) return
      const sign = document.querySelector('.go')?.textContent.trim()
      if (sign && sign !== 'GO') departing = sign
      if (departing && !sign) {
        // The stage swap should have a fully covered frame across the playfield.
        const row = ctx.getImageData(0, 80, canvas.width, 1).data
        const dark = row[3] === 255 && Math.max(row[0], row[1], row[2]) < 40
        if (dark && row.every((value, i) => value === row[i % 4])) {
          window.coveredExits.push(departing)
          departing = ''
        }
      }
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
}

test('both control guides follow the last active controller and handle disconnects', async ({
  page,
}, info) => {
  const [id, mapping, keys] = {
    keyboard: ['Xbox Wireless Controller', 'standard', ['X', 'A', 'B', 'Y']],
    gamepad: ['057e-2009-Pro Controller', 'standard', ['Y', 'B', 'A', 'X']],
    touch: ['USB joystick', '', ['1', '2', '3', '4']],
    'roxy-keyboard': ['054c-09cc-Wireless Controller', 'standard', ['□', '✕', '○', '△']],
  }[info.project.name]
  await page.goto('/')
  await page.evaluate(
    ([id, mapping]) => {
      const pad = { id, mapping, index: 0, connected: true, buttons: [], axes: [0, 0] }
      window.testPads = [pad, { ...pad, id: 'DualSense Wireless Controller', mapping: 'standard', index: 1 }]
    },
    [id, mapping],
  )
  const deck = page.locator('.reference .control-deck')
  await expect(deck.locator('kbd.pad-key')).toHaveText(keys)
  await page.evaluate(() => (window.testPads[1].axes = [0.3, 0]))
  await expect(deck.locator('.controller-note strong')).toHaveText('DualSense')
  await page.evaluate(() => (window.testPads[1].axes = [0, 0]))
  await page.getByRole('button', { name: 'How to play' }).click()
  const guide = page.getByRole('dialog')
  await expect(guide.locator('kbd.pad-key')).toHaveText(['□', '✕', '○', '△'])
  await expect(guide.getByRole('img', { name: 'Square' })).toBeVisible()
  await expect(guide.locator('.controller-note')).toContainText('Options')
  await page.evaluate(() => (window.testPads[1] = null))
  await expect(guide.locator('kbd.pad-key')).toHaveText(keys)
  await page.evaluate(() => (window.testPads = []))
  await expect(guide.locator('.device-tabs [aria-pressed=true]')).toHaveText(
    info.project.name === 'touch' ? 'touch' : 'keyboard',
  )
})

test('custom controls persist through reload, pause, pickup and throwing', async ({ page }, info) => {
  const gamepad = info.project.name === 'gamepad'
  const button = (name) => page.getByRole('button', { name, exact: true })
  const slot = (action) => page.locator('[data-binding="' + action + '"]')
  const edit = async (action, key, index) => {
    await slot(action).click()
    await expect(slot(action)).toHaveAttribute('aria-pressed', 'true')
    if (gamepad) await padPress(page, index)
    else await page.keyboard.press(key)
    await expect(slot(action)).toHaveAttribute('aria-pressed', 'false')
  }
  await page.clock.install()
  await page.goto('/')
  if (gamepad) {
    // Open and arm the strike slot without using the mouse. The opening press must be ignored.
    for (const item of [
      'Local co-op',
      'Online co-op',
      'How to play',
      'Global ranking',
      'Customize controls',
    ]) {
      await padPress(page, 15)
      await expect(button(item)).toBeFocused()
    }
    await padPress(page, 0)
    await expect(slot('strike')).toBeFocused()
    await padPress(page, 0)
    await expect(slot('strike')).toHaveAttribute('aria-pressed', 'true')
    await padPress(page, 5)
  } else {
    await button('How to play').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Customize controls' }).click()
    await slot('strike').click()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('status')).toContainText('Reserved key')
    await page.keyboard.press('Escape')
    await expect(slot('strike').locator('kbd')).toHaveText('J')
    await edit('strike', 'f')
    await edit('jumpAlt', 'z')
  }
  const strike = gamepad ? 'R1' : 'F'
  const toss = gamepad ? 'L2' : 'U'
  await expect(slot('strike').locator('kbd')).toHaveText(strike)
  await edit('throw', 'u', 6)
  await edit('right', 'r', 7)
  await edit('pause', 'o', 8)
  await edit('special', 'k', 0)
  await expect(page.getByRole('status')).toContainText('Controls swapped')
  await expect(slot('jump').locator('kbd')).toHaveText(gamepad ? '○' : 'L')
  await button('Restore defaults').click()
  await expect(slot('strike').locator('kbd')).toHaveText(gamepad ? '□' : 'J')
  await button('Undo').click()
  await expect(slot('strike').locator('kbd')).toHaveText(strike)
  await button('Done').click()
  if (!gamepad) {
    await expect(page.getByRole('dialog')).toContainText('How to play', { ignoreCase: true })
    await button('Got it').click()
  }
  await button('Mute sound').click()
  await page.reload()
  const deck = page.locator('.reference')
  if (info.project.name === 'touch') await button('keyboard').click()
  await expect(deck.locator('.binding').nth(1).locator('kbd')).toHaveText(strike)
  await expect(deck.locator('.binding').last().locator('kbd')).toHaveText(toss)
  await button('Start game').click()
  await button('Skip intro').click()
  await button('Hit the streets').click()
  await expect(page.locator('.time-hud')).toBeVisible({ timeout: 30000 })
  const canvas = await page.locator('.game-canvas canvas').elementHandle()
  if (gamepad) await padPress(page, 8)
  else await page.keyboard.press('o')
  const clock = await page.locator('.time-hud').textContent()
  await page.getByRole('dialog').getByRole('button', { name: 'Customize controls' }).click()
  await expect(slot('strike').locator('kbd')).toHaveText(strike)
  await button('Done').click()
  await expect(page.locator('.time-hud')).toHaveText(clock)
  if (gamepad) await padPress(page, 0)
  else await page.keyboard.press('o')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await canvas.evaluate((el) => el.isConnected)).toBe(true)
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 200)))
  const input = async (buttons) => {
    if (gamepad) return setPad(page, buttons)
    for (const [index, key] of [
      [5, 'f'],
      [6, 'u'],
      [7, 'r'],
    ]) {
      if (buttons.includes(index)) await page.keyboard.down(key)
      else await page.keyboard.up(key)
    }
  }
  await input([5, 7])
  const hint = page.locator('.pickup-hint')
  for (let i = 0; i < 30 && !(await hint.isVisible()); i++) await page.clock.runFor(60)
  await input([])
  await page.clock.runFor(170)
  await expect(hint).toHaveText(strike + ' Pick up bat')
  await input([5])
  await page.clock.runFor(65)
  await input([])
  await page.clock.runFor(370)
  await expect(page.locator('.weapon-count')).toHaveText('Bat ×6')
  if (info.project.name !== 'touch') await expect(page.locator('.throw-hint')).toHaveText(toss + ' Throw')
  await input([6])
  await page.clock.runFor(65)
  await input([])
  await page.clock.runFor(220)
  await expect(page.locator('.weapon-count')).toHaveCount(0)
})

test('fullscreen fits the screen, preserves the game and restores the cabinet', async ({ page }, info) => {
  const native = info.project.name === 'keyboard'
  const touch = info.project.name === 'touch'
  const [width, height] = {
    keyboard: [1920, 1080],
    gamepad: [1680, 720],
    touch: [844, 390],
    'roxy-keyboard': [1024, 768],
  }[info.project.name]
  if (!native)
    await page.addInitScript(() => {
      Element.prototype.requestFullscreen = undefined
    })
  await page.setViewportSize({ width, height })
  await page.goto('/')
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('Enter fullscreen').click()
  await expect(page.locator('.machine')).toHaveClass(/immersive/)
  expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(native)
  await expect(page.locator('.reference')).toBeHidden()
  await expect(page.locator('.marquee')).toBeInViewport({ ratio: 1 })
  await button('Start game').click()
  await button('Skip intro').click()
  await button('Hit the streets').click()
  await expect(page.locator('.time-hud')).toBeVisible({ timeout: 30000 })
  const canvas = await page.locator('.game-canvas canvas').elementHandle()
  const check = async () => {
    await expect.poll(() => canvas.boundingBox()).toEqual({ x: 0, y: 0, width, height })
    await expect.poll(() => canvas.evaluate((el) => el.height)).toBe(Math.round((640 * height) / width))
    expect(await page.evaluate(() => document.querySelector('.machine').scrollHeight)).toBe(height)
    await expect(button('Exit fullscreen')).toBeInViewport({ ratio: 1 })
  }
  await check()
  if (touch) {
    await page.setViewportSize({ width: height, height: width })
    await expect(page.locator('.action-strike')).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width, height })
    await check()
  }
  await button('Pause game').click()
  const clock = await page.locator('.time-hud').textContent()
  await page.getByRole('dialog').getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.locator('.machine')).not.toHaveClass(/immersive/)
  await expect(page.locator('.time-hud')).toHaveText(clock)
  await expect.poll(() => canvas.evaluate((el) => el.height)).toBe(320)
  await button('Resume').click()
  expect(await canvas.evaluate((el) => el.isConnected)).toBe(true)
  if (!touch) await expect(page.locator('.reference')).toBeVisible()
})

test('accept the rescue mission before the clock starts', async ({ page }, info) => {
  const mode = info.project.name
  const reduced = mode === 'roxy-keyboard'
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' })
  await observeAudio(page)
  await page.clock.install()
  await page.goto('/')
  const press = async (name) => {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button).toBeVisible()
    if (mode === 'gamepad') await padPress(page, 0)
    else if (mode === 'touch') await button.tap()
    else await page.keyboard.press('Enter')
  }
  await press('Start game')
  const auto = page.getByRole('button', { name: 'Auto advance' })
  await expect(auto).toHaveAttribute('aria-pressed', String(!reduced))
  if (mode === 'keyboard') {
    await auto.click()
    await page.clock.fastForward(8000)
    await expect(page.locator('[data-shot="room"]')).toBeVisible()
    await auto.click()
  }
  const clips = []
  for (const [id, speaker] of [
    ['room', 'Felipe Kummer'],
    ['door', 'Captain Crashtooth'],
    ['hostage', 'Captain Crashtooth'],
    ['police', 'Officer Vega'],
  ]) {
    const panel = page.locator('[data-shot="' + id + '"]')
    await expect(panel.getByRole('heading', { name: speaker })).toBeVisible()
    await panel.locator('img').evaluate((img) => img.decode())
    clips.push('story/' + id + '.mp3')
    await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.story)).toEqual(clips)
    if (id === 'police') break
    if (mode === 'keyboard') await page.clock.fastForward(6000)
    else {
      if (reduced) await page.clock.fastForward(8000)
      await expect(panel).toBeVisible()
      await press('Next')
    }
  }
  await page.clock.fastForward(8000)
  await expect(page.locator('.time-hud,.game-canvas,.won')).toHaveCount(0)
  await expect(page.locator('.dialogue-text')).toContainText('Bring him home!')
  await press('I’m in')
  await expect(page.getByRole('group', { name: 'Difficulty' })).toBeVisible()
  if (mode !== 'gamepad')
    await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.speaking.size)).toBe(0)
})

for (const language of ['pt-BR', 'es-MX']) {
  test(language + ' persists, switches narration and keeps a paused fight intact', async ({ page }, info) => {
    const mode = info.project.name
    const hero = { keyboard: 'fuse', gamepad: 'volt', touch: 'brick', 'roxy-keyboard': 'roxy' }[mode]
    const other = language === 'pt-BR' ? 'es-MX' : 'pt-BR'
    const t = messages[language]
    const button = (name) => page.getByRole('button', { name, exact: true })
    const choose = (code) => button(languageNames[code])
    const picker = page.locator('#language-button')
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await observeAudio(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(() => {
      const key = 'bitrot-brawl.cabinet.v1'
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            best: 5290,
            unlocked: true,
            difficulty: 'easy',
            language: 'unknown',
          }),
        )
    })
    await page.goto('/')
    await expect(picker).toHaveAccessibleName('Language · English')
    if (mode === 'gamepad') {
      await padPress(page, 14)
      await expect(picker).toBeFocused()
      await padPress(page, 0)
      await expect(choose('en')).toBeFocused()
      await padPress(page, 13)
      if (language === 'es-MX') await padPress(page, 13)
      await padPress(page, 0)
    } else if (mode === 'touch') {
      await picker.tap()
      await choose(language).tap()
    } else {
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('Enter')
      await page.keyboard.press('ArrowDown')
      if (language === 'es-MX') await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
    }
    await expect(page.locator('html')).toHaveAttribute('lang', language)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', language)
    await expect(page.locator('.score.high strong')).toHaveText('005290')
    await button(t.openVault).click()
    await expect(page.getByRole('link', { name: t.story.schedule })).toHaveAttribute(
      'href',
      portfolio.schedule,
    )
    await checkCvDownload(page, language)
    await picker.click()
    await choose(other).click()
    await checkCvDownload(page, other)
    await picker.click()
    await choose(language).click()
    await page.locator('.reward button').click()
    await button(t.guide).click()
    await expect(page.getByRole('dialog')).toContainText(t.guideGoal)
    await button(t.gotIt).click()
    await button(t.start).click()
    const story = () => page.evaluate(() => window.cabinetAudioTest.story)
    await expect.poll(story).toEqual(['story/' + language + '/room.mp3'])
    await picker.click()
    await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.state())).toBe('suspended')
    await choose(other).click()
    await expect(page.locator('.dialogue p')).toHaveText(messages[other].story.lines.room)
    await expect.poll(story).toContain('story/' + other + '/room.mp3')
    await picker.click()
    await choose(language).click()
    for (const panel of ['room', 'door', 'hostage', 'police']) {
      await expect(page.locator('.dialogue p')).toHaveText(t.story.lines[panel])
      await expect.poll(story).toContain('story/' + language + '/' + panel + '.mp3')
      await button(panel === 'police' ? t.story.accept : t.story.next).click()
    }
    await expect(page.locator('.difficulty-options button[aria-pressed=true]')).toHaveText('fácil')
    await page
      .locator('.fighter')
      .nth(fighters.findIndex((f) => f.id === hero))
      .click()
    await expect(page.locator('.fighter-stats b')).toHaveText(t.fighters[hero].special)
    await button(t.fight).click()
    const health = page.getByRole('meter', { name: 'Vida' })
    await expect(health).toBeVisible({ timeout: 30000 })
    await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.bankReady())).toBe(true)
    if (mode === 'gamepad') {
      // Lightning keeps pulsing after button release, including with reduced camera motion.
      await padPress(page, 1)
      await expect.poll(() => page.evaluate(() => window.rumbles.length)).toBeGreaterThan(1)
    } else await page.keyboard.press('l')
    await expect
      .poll(() => page.evaluate(() => [...window.cabinetAudioTest.effects]))
      .toContain(language + '/' + hero)
    await button(t.pause).click()
    if (mode === 'gamepad') expect(await page.evaluate(() => window.rumbleResets)).toBeGreaterThan(0)
    const clock = await page.locator('.time-hud').textContent()
    const canvas = await page.locator('.game-canvas canvas').elementHandle()
    await choose(other).click()
    await expect(page.getByRole('dialog')).toContainText(messages[other].districts[0])
    await expect(page.locator('.time-hud')).toHaveText(clock)
    await button(messages[other].resume).click()
    await expect(page.locator('.bezel span').first()).toHaveText(messages[other].districts[0])
    expect(await canvas.evaluate((el) => el.isConnected)).toBe(true)
    expect(errors).toEqual([])
  })
}

test('difficulty selection survives reload, pause and continue', async ({ page }, info) => {
  const mode = info.project.name
  const [level, count] = {
    keyboard: ['extreme', 110],
    'roxy-keyboard': ['normal', 72],
    gamepad: ['easy', 53],
    touch: ['hard', 91],
  }[mode]
  await page.addInitScript(() => {
    const key = 'bitrot-brawl.cabinet.v1'
    if (!localStorage.getItem(key)) {
      localStorage.setItem(
        key,
        JSON.stringify({ best: 2590, unlocked: true, muted: true, difficulty: 'invalid' }),
      )
    }
  })
  await page.clock.install()
  await page.goto('/')
  const start = page.getByRole('button', { name: 'Start game' })
  await start.click()
  await page.getByRole('button', { name: 'Skip intro' }).click()
  const choices = page.getByRole('group', { name: 'Difficulty' })
  const selected = choices.getByRole('button', { pressed: true })
  await expect(selected).toHaveText('normal')
  if (mode === 'gamepad') await padPress(page, 13)
  else if (mode === 'touch') await choices.getByRole('button', { name: level }).tap()
  else {
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press(level === 'extreme' ? 'ArrowUp' : 'ArrowDown')
  }
  await expect(selected).toHaveText(level)
  await expect(page.locator('.difficulty-label')).toContainText(count + ' enemies')
  await page.reload()
  await expect(page.locator('.score.high strong')).toHaveText('002590')
  await expect(page.getByRole('button', { name: 'Open portfolio vault' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toBeVisible()
  await start.click()
  await page.keyboard.press('Escape')
  await expect(selected).toHaveText(level)
  await page.getByRole('button', { name: 'Hit the streets' }).click()
  const health = page.getByRole('meter', { name: 'Health' })
  await expect(health).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Pause game' }).click()
  await expect(page.getByRole('dialog').locator('.mode')).toHaveText(level)
  if (mode === 'touch') {
    await expect(page.locator('.action-pad button')).toHaveText(['HIT', 'JUMP', 'SP', 'THROW'])
    await expect(page.locator('.action-throw')).toBeDisabled()
    const portrait = page.viewportSize()
    for (const size of [{ width: portrait.height, height: portrait.width }, portrait]) {
      await page.setViewportSize(size)
      const field = await page.locator('.field').boundingBox()
      const canvas = await page.locator('.game-canvas canvas').boundingBox()
      expect(canvas).toEqual(field)
      expect(canvas.width / canvas.height).toBeCloseTo(2)
      expect((await page.locator('.action-strike').boundingBox()).y).toBeGreaterThanOrEqual(
        field.y + field.height,
      )
    }
  }
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.locator('.free-play')).toHaveText(level)
  if (level === 'extreme') {
    await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 150)))
    await page.keyboard.down('ArrowRight')
    await page.clock.runFor(850)
    await page.keyboard.up('ArrowRight')
    await page.clock.runFor(25_000)
    await page.clock.resume()
    await expect(page.locator('.lost .mode')).toHaveText(level)
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(health).toHaveAttribute('aria-valuenow', '112')
    await expect(page.locator('.free-play')).toHaveText(level)
  }
})

async function startItemFight(page, mode, fighter) {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  if (mode === 'keyboard') await observeAudio(page)
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Start game' }).click()
  await page.getByRole('button', { name: 'Skip intro' }).click()
  await page.locator('[data-fighter="' + fighter + '"]').click()
  await page.getByRole('button', { name: 'Hit the streets' }).click()
  await expect(page.getByRole('meter', { name: 'Health' })).toBeVisible({ timeout: 30_000 })
  if (mode === 'keyboard')
    await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.bankReady())).toBe(true)
  const touch = mode === 'touch' ? await touchDriver(page) : null
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 160)))
  const input = async ({ right = false, hit = false, jump = false, toss = false } = {}) => {
    if (touch) return touch(right, jump, false, hit, toss)
    if (mode === 'gamepad')
      return setPad(page, [...(hit ? [2] : []), ...(jump ? [0] : []), ...(toss ? [3] : [])], right)
    for (const [key, held] of Object.entries({ ArrowRight: right, k: jump, j: hit, i: toss })) {
      if (held) await page.keyboard.down(key)
      else await page.keyboard.up(key)
    }
  }
  return { input, errors }
}

async function grabFirstBat(page, mode, fighter) {
  const { input, errors } = await startItemFight(page, mode, fighter)
  await input({ right: true, hit: true })
  const counter = page.locator('.weapon-count')
  const hint = page.locator('.pickup-hint')
  for (let i = 0; i < 30 && !(await hint.isVisible()); i++) await page.clock.runFor(60)
  await input()
  if (mode === 'keyboard') await page.keyboard.press('c')
  await page.clock.runFor(170)
  const button = mode === 'touch' ? 'HIT' : mode === 'gamepad' ? '□' : 'J'
  await expect(hint).toHaveText(button + ' Pick up bat')
  await expect(counter).toHaveCount(0)
  await input({ hit: true })
  await page.clock.runFor(65)
  await input()
  await expect(counter).toHaveCount(0)
  await page.clock.runFor(370)
  await expect(hint).toHaveCount(0)
  await expect(counter).toHaveText('Bat ×6')
  const box = await counter.boundingBox()
  const panel = await page.locator('.fighter-hud').boundingBox()
  expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width)
  return { input, errors, counter, hint }
}

test('smash the first crate, crouch to collect the bat and hit a rival with the same controls', async ({
  page,
}, info) => {
  const mode = info.project.name
  const fighter = { keyboard: 0, gamepad: 1, touch: 2, 'roxy-keyboard': 3 }[mode]
  const { input, errors, counter } = await grabFirstBat(page, mode, fighter)
  const strikes = () => page.evaluate(() => window.rumbles)
  if (mode === 'gamepad') {
    const pulses = await strikes()
    expect(pulses[0].strongMagnitude).toBeLessThan(pulses.at(-1).strongMagnitude)
  }
  await input({ hit: true })
  for (let i = 0; i < 25 && (await counter.textContent()) === 'Bat ×6'; i++) await page.clock.runFor(100)
  await expect(counter).toHaveText('Bat ×5')
  if (mode === 'gamepad') expect((await strikes()).at(-1).strongMagnitude).toBeGreaterThan(0.6)
  if (mode === 'keyboard')
    expect(await page.evaluate(() => [...window.cabinetAudioTest.effects])).toEqual(
      expect.arrayContaining(['crate', 'pickup', 'bat']),
    )
  expect(errors).toEqual([])
})

test('throw the first bat at REX, then pick it up from the pavement and swing again', async ({
  page,
}, info) => {
  const mode = info.project.name
  const { input, counter, hint, errors } = await grabFirstBat(page, mode, 0)
  if (mode === 'touch') await expect(page.locator('.action-throw')).toBeEnabled()
  else await expect(page.locator('.throw-hint')).toHaveText(mode === 'gamepad' ? '△ Throw' : 'I Throw')
  await input({ toss: true })
  await page.clock.runFor(65)
  await expect(counter).toHaveText('Bat ×6')
  await input()
  await page.clock.runFor(220)
  await expect(counter).toHaveCount(0)
  await expect(page.locator('.throw-hint')).toHaveCount(0)
  await expect(hint).toHaveCount(0)
  if (mode === 'touch') await expect(page.locator('.action-throw')).toBeDisabled()
  await input({ right: true })
  // The bounce depends on where REX met the throw. Walk until the bat is in reach.
  for (let i = 0; i < 10 && !(await hint.isVisible()); i++) await page.clock.runFor(48)
  await input()
  await expect(hint).toContainText('bat')
  await expect(page.locator('.score:not(.high) strong')).toHaveText('000010')
  await input({ hit: true })
  await page.clock.runFor(255)
  await expect(counter).toHaveText('Bat ×6')
  if (mode === 'touch') await expect(page.locator('.action-throw')).toBeEnabled()
  for (let i = 0; i < 26 && (await counter.textContent()) === 'Bat ×6'; i++) await page.clock.runFor(80)
  await expect(counter).toHaveText('Bat ×5')
  expect(errors).toEqual([])
})

test('carry a bat through a running jump, lose it on knockdown and crouch to reclaim it', async ({
  page,
}, info) => {
  const mode = info.project.name
  const { input, errors, counter, hint } = await grabFirstBat(page, mode, 0)
  await page.clock.runFor(65)
  await input({ right: true })
  await page.clock.runFor(400)
  await input({ jump: true })
  await page.clock.runFor(320)
  await expect(counter).toHaveText('Bat ×6')
  await input()
  for (let i = 0; i < 90 && (await counter.isVisible()); i++) await page.clock.runFor(100)
  await expect(counter).toHaveCount(0)
  await expect(hint).toHaveCount(0)
  for (let i = 0; i < 13 && !(await hint.isVisible()); i++) await page.clock.runFor(80)
  await expect(hint).toContainText('bat')
  await expect(counter).toHaveCount(0)
  await input({ hit: true })
  await page.clock.runFor(280)
  await expect(counter).toHaveText('Bat ×6')
  await expect(hint).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a rival picks up the bat if the player leaves it on the pavement', async ({ page }, info) => {
  const mode = info.project.name
  if (mode !== 'keyboard') await observeAudio(page)
  const { counter, hint, errors } = await grabFirstBat(page, mode, 0)
  await page.evaluate(() => window.cabinetAudioTest.effects.clear())
  for (let i = 0; i < 100 && !(await hint.isVisible()); i++) await page.clock.runFor(100)
  await expect(hint).toContainText('bat')
  await page.clock.runFor(2000)
  await expect(counter).toHaveCount(0)
  await expect(hint).toHaveCount(0)
  expect(await page.evaluate(() => window.cabinetAudioTest.effects.has('pickup'))).toBe(true)
  expect(errors).toEqual([])
})

test('each weapon grip lands on a painted pixel of the loaded animation frame', async ({ page }, info) => {
  const index = ['keyboard', 'gamepad', 'touch', 'roxy-keyboard'].indexOf(info.project.name)
  await page.goto('/')
  for (const grips of [heroGrips, rivalGrips]) {
    const [id, frames] = Object.entries(grips)[index]
    const missing = await page.evaluate(
      async ({ id, frames }) => {
        const sheet = new Image()
        sheet.src = '/assets/sprites/' + id + '-weapon.webp'
        await sheet.decode()
        const canvas = document.createElement('canvas')
        canvas.width = sheet.width
        canvas.height = sheet.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(sheet, 0, 0)
        const columns = canvas.width / 192
        const gaps = []
        frames.forEach(([dx, dy], i) => {
          const x = (i % columns) * 192 + 92 + dx
          const y = Math.floor(i / columns) * 144 + 142 - dy
          if (!ctx.getImageData(x, y, 1, 1).data[3]) gaps.push(i)
        })
        return gaps
      },
      { id, frames },
    )
    expect(missing, id).toEqual([])
  }
})

test('hang back, get knocked down by the thrown bat and grab it before the crew can', async ({
  page,
}, info) => {
  const mode = info.project.name
  const { input, errors } = await startItemFight(page, mode, 0)
  // Stop at the first wave, independent of where a render frame lands
  // relative to the simulation's 60 Hz tick.
  const go = page.locator('.go')
  await page.clock.runFor(1750)
  await expect(go).toBeVisible()
  await input({ right: true })
  for (let i = 0; i < 20 && (await go.isVisible()); i++) await page.clock.runFor(40)
  await expect(go).toHaveCount(0)
  await input()
  const health = page.getByRole('meter', { name: 'Health' })
  await page.clock.runFor(2000)
  await expect(health).toHaveAttribute('aria-valuenow', '112')
  await page.clock.runFor(750)
  await expect(health).toHaveAttribute('aria-valuenow', '103')
  const hint = page.locator('.pickup-hint')
  await expect(hint).toHaveCount(0)
  if (mode === 'keyboard') {
    const sounds = await page.evaluate(() => [...window.cabinetAudioTest.effects])
    expect(sounds).toEqual(expect.arrayContaining(['hurt', 'fuseDown', 'bat', 'fall', 'land']))
    expect(sounds).not.toContain('fuseHurt')
    expect(sounds).not.toContain('crate')
  }
  await input({ right: true })
  for (let i = 0; i < 23 && !(await hint.isVisible()); i++) await page.clock.runFor(50)
  await expect(hint).toContainText('bat')
  await input({ hit: true })
  await page.clock.runFor(250)
  await expect(page.locator('.weapon-count')).toHaveText('Bat ×6')
  await expect(hint).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a jump kick disarms REX and his bat can be picked up without opening the crate', async ({
  page,
}, info) => {
  const mode = info.project.name
  const { input, errors } = await startItemFight(page, mode, 0)
  // Rush past the crate to bait a swing instead of a throw.
  await input({ right: true })
  await page.clock.runFor(1800)
  await input({ jump: true, hit: true })
  await page.clock.runFor(490)
  await input({ right: true })
  await page.clock.runFor(350)
  await input()
  await page.clock.runFor(105)
  const counter = page.locator('.weapon-count')
  await expect(page.locator('.pickup-hint')).toContainText('bat')
  await expect(counter).toHaveCount(0)
  if (mode === 'keyboard') {
    const sounds = await page.evaluate(() => [...window.cabinetAudioTest.effects])
    expect(sounds).toEqual(expect.arrayContaining(['kick', 'rexHit']))
    expect(sounds).not.toContain('fusePunch')
    expect(sounds).not.toContain('rexKO')
    expect(sounds).not.toContain('crate')
  }
  await input({ hit: true })
  await page.clock.runFor(295)
  await expect(counter).toHaveText('Bat ×6')
  // Keeping Strike held should swing as soon as the fighter stands up.
  for (let i = 0; i < 10 && (await counter.textContent()) === 'Bat ×6'; i++) await page.clock.runFor(45)
  await expect(counter).toHaveText('Bat ×5')
  expect(errors).toEqual([])
})

test('finish the campaign through the cabinet controls and reopen the earned vault', async ({
  page,
}, info) => {
  const guest = info.project.name === 'roxy-keyboard'
  const mode = guest ? 'keyboard' : info.project.name,
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const checkAudio = info.project.name === 'keyboard'
  await observeAudio(page)
  await page.clock.install()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Bitrot Brawl' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Download résumé' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open portfolio vault' })).toHaveCount(0)
  if (checkAudio) {
    await page.keyboard.press('Shift')
    await expect
      .poll(() => page.evaluate(() => window.cabinetAudioTest.tracks))
      .toContain('elevenlabs/insert-coin.mp3')
    await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.bankReady())).toBe(true)
  }
  if (mode === 'gamepad') {
    await padPress(page, 9)
    await expect(page.locator('[data-shot="room"]')).toBeVisible()
    await padPress(page, 1)
    await padPress(page, 15)
    await padPress(page, 0)
  } else if (mode === 'touch') {
    await page.getByRole('button', { name: 'Start game' }).tap()
    await page.getByRole('button', { name: 'Skip intro' }).tap()
    await page.locator('[data-fighter="2"]').tap()
    await page.getByRole('button', { name: 'Hit the streets' }).tap()
  } else {
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-shot="room"]')).toBeVisible()
    await page.keyboard.press('Escape')
    if (checkAudio) {
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowLeft')
    }
    if (guest) await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
  }
  await expect(page.getByRole('meter', { name: 'Health' })).toBeVisible({ timeout: 30_000 })
  const fighter = guest ? 'Roxy' : { touch: 'Brick', gamepad: 'Volt', keyboard: 'Fuse' }[mode]
  await expect(page.locator('.health-name')).toContainText(fighter)
  await expect(page.locator('.time-hud')).toContainText(/7:00|6:5\d/)
  if (!guest) await checkWalkArtwork(page, fighter)
  if (checkAudio) {
    await watchDistrictExits(page)
    const level = () => page.evaluate(() => window.cabinetAudioTest.peak())
    await expect.poll(level).toBeGreaterThan(0.005)
    await page.getByRole('button', { name: 'Mute sound' }).click()
    await expect.poll(level).toBeLessThan(0.001)
    await page.getByRole('button', { name: 'Turn sound on' }).click()
    await expect.poll(level).toBeGreaterThan(0.005)
  }
  if (mode === 'gamepad') await padPress(page, 9)
  else if (mode === 'touch') await page.getByRole('button', { name: 'Pause game' }).tap()
  else await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'PAUSED' })).toBeVisible()
  if (checkAudio)
    await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.state())).toBe('suspended')
  const remaining = await page.locator('.time-hud').innerText()
  await page.waitForTimeout(1100)
  expect(await page.locator('.time-hud').innerText()).toBe(remaining)
  if (mode === 'gamepad') await padPress(page, 0)
  else if (mode === 'touch') await page.getByRole('button', { name: 'Resume' }).tap()
  else await page.keyboard.press('Escape')
  const driveTouch = mode === 'touch' ? await touchDriver(page) : null
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 150)))
  if (mode === 'gamepad') {
    // Walk into range of both attackers. Spaced hits reset the stagger counter,
    // so wait for ground contact before comparing the knockdown with a light hit.
    await setPad(page, [], true)
    await page.clock.runFor(1750)
    await setPad(page, [])
    const landed = () => page.evaluate(() => window.cabinetAudioTest.effects.has('fall'))
    for (let i = 0; i < 50 && !(await landed()); i++) await page.clock.runFor(100)
    expect(await landed()).toBe(true)
    const rumbles = await page.evaluate(() => window.rumbles)
    expect(rumbles.length).toBeGreaterThanOrEqual(3)
    expect(rumbles[0].type).toBe('dual-rumble')
    expect(rumbles.at(-1).strongMagnitude).toBeGreaterThan(rumbles[0].strongMagnitude)
    expect(rumbles.at(-1).duration).toBeGreaterThan(rumbles[0].duration)
  }
  if (checkAudio) {
    // Plant a foot before the jump-heavy combat routine repeatedly resets the walk cycle.
    await page.keyboard.down('ArrowRight')
    await page.clock.runFor(660)
    await page.keyboard.up('ArrowRight')
    expect(await page.evaluate(() => [...window.cabinetAudioTest.effects])).toContain('step')
  }
  if (mode === 'keyboard') await page.keyboard.down('j')
  let moved = false,
    fightTick = 0,
    tick = 0,
    lastClock = ''
  const stages = new Set(),
    bosses = new Set()
  while (tick * 0.2 < 420) {
    const screen = await page.evaluate(() => {
      return {
        district: document.querySelector('.bezel span')?.textContent,
        walk: !!document.querySelector('.go,.district-intro'),
        boss: document.querySelector('.boss-meter span')?.textContent?.trim(),
        clock: document.querySelector('.time-hud')?.textContent,
        won: !!document.querySelector('.rescue,.won'),
        lost: !!document.querySelector('.lost'),
      }
    })
    if (screen.won || screen.lost) break
    stages.add(screen.district)
    if (screen.boss) bosses.add(screen.boss)
    lastClock = screen.clock
    // Let the crew close before Sonic Boom. Fuse counters on the first jump,
    // so Crossfire can catch enemies on both sides instead of firing into empty space.
    fightTick = screen.walk ? 0 : fightTick + 1
    const firstSpecial = guest ? 10 : fighter === 'Fuse' ? 8 : 1
    const jump = !screen.walk && fightTick % 7 === 0
    const special = fightTick >= firstSpecial && (fightTick - firstSpecial) % 4 === 0
    if (driveTouch) await driveTouch(screen.walk, jump, special)
    else if (mode === 'gamepad')
      await setPad(page, [2, ...(jump ? [0] : []), ...(special ? [1] : [])], screen.walk)
    else {
      if (moved !== screen.walk) {
        if (screen.walk) await page.keyboard.down('ArrowRight')
        else await page.keyboard.up('ArrowRight')
      }
      if (jump) await page.keyboard.press('k')
      if (special) await page.keyboard.press('l')
    }
    moved = screen.walk
    tick++
    await page.clock.runFor(200)
  }
  if (driveTouch) await driveTouch(false, false, false, false)
  if (mode === 'gamepad') await setPad(page, [])
  if (mode === 'keyboard') {
    await page.keyboard.up('j')
    await page.keyboard.up('ArrowRight')
  }
  await expect(page.getByRole('region', { name: 'Felipe rescued' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Download résumé' })).toHaveCount(0)
  await expect(page.locator('.story-place')).toContainText(fighter)
  if (checkAudio)
    await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.story)).toContain('story/rescue.mp3')
  if (mode === 'gamepad') {
    await page.clock.runFor(64)
    await setPad(page, [0])
    await page.clock.runFor(64)
    await setPad(page, [])
  } else if (mode === 'touch') await page.getByRole('button', { name: 'Go home' }).tap()
  else if (guest) await page.keyboard.press('Enter')
  else await page.clock.runFor(6300)
  await expect(page.getByRole('heading', { name: 'CITY SAVED!' })).toBeVisible()
  await page.locator('.gift-scene img').evaluate((img) => img.decode())
  await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.story)).toContain('story/gift.mp3')
  expect([...stages]).toEqual(['Voltage Row', 'Rustwater Docks', 'Switchyard Nine', 'The Mainframe'])
  expect([...bosses]).toEqual(['Foreman Marcos', 'Captain Crashtooth'])
  const sounds = await page.evaluate(() => [...window.cabinetAudioTest.effects])
  const specials = sounds.filter((cue) => ['fuse', 'volt', 'brick', 'roxy'].includes(cue))
  expect(specials).toEqual([fighter.toLowerCase()])
  expect(sounds).toContain(fighter.toLowerCase() + 'Punch')
  expect(sounds).toEqual(expect.arrayContaining(Object.keys(enemies).map((name) => name + 'KO')))
  expect(sounds).not.toContain(undefined)
  if (checkAudio) {
    expect(await page.evaluate(() => window.coveredExits)).toEqual(['Dock road', 'Rail spur', 'Core access'])
    await expect
      .poll(() => page.evaluate(() => window.cabinetAudioTest.tracks))
      .toEqual([
        'elevenlabs/insert-coin.mp3',
        'bitrot-brawl.mp3',
        'midnight-harbor-brawl.mp3',
        'elevenlabs/dock-enforcer.mp3',
        'bitrot-brawl.mp3',
        'midnight-harbor-brawl.mp3',
        'elevenlabs/black-flag.mp3',
        'elevenlabs/city-restored.mp3',
      ])
    expect(await page.evaluate(() => window.cabinetAudioTest.loopSeconds)).toMatchObject({
      'bitrot-brawl.mp3': 60,
      'midnight-harbor-brawl.mp3': 60,
      // Resampling a 48 kHz master for the device can change its length by one sample.
      'elevenlabs/insert-coin.mp3': expect.closeTo(24, 4),
      'elevenlabs/dock-enforcer.mp3': expect.closeTo(32, 4),
      'elevenlabs/black-flag.mp3': expect.closeTo(25.6, 4),
      'elevenlabs/city-restored.mp3': expect.closeTo(16, 4),
    })
    const requiredSounds = [
      'select',
      'confirm',
      'step',
      'swing',
      'jump',
      'land',
      'punch',
      'fuseUppercut',
      'cross',
      'kick',
      'heavy',
      'ko',
      'fall',
      'snarl',
      'zap',
    ]
    expect(sounds).toEqual(expect.arrayContaining(requiredSounds))
  }
  await page.clock.resume()
  await postRun(page, ['Mel'])
  await checkCvDownload(page, 'en')
  const schedule = page.getByRole('link', { name: 'Schedule 15 minutes' })
  await expect(schedule).toHaveAttribute('href', 'https://calendar.app.google/C7M4Y6x4j3RpTKV76')
  await expect(schedule).toHaveAttribute('target', '_blank')
  await expect(page.getByRole('link', { name: 'felipe.s.kummer@gmail.com' })).toHaveAttribute(
    'href',
    'mailto:felipe.s.kummer@gmail.com',
  )
  await expect(page.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
    'href',
    'https://linkedin.com/in/felipe-kummer-dev',
  )
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/FsKummer',
  )
  await page.reload()
  await page.getByRole('button', { name: 'Open portfolio vault' }).click()
  await expect(schedule).toBeVisible()
  await expect(page.getByRole('link', { name: 'Download résumé' })).toBeVisible()
  expect(await page.evaluate(() => window.cabinetAudioTest.story)).toEqual([])
  expect(errors).toEqual([])
  console.log(fighter + ' cleared the four districts with ' + lastClock + ' on the game clock')
})
