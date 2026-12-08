import { expect, test } from '@playwright/test'
import { observeAudio } from './observe-audio.mjs'

async function installPad(page) {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    window.arcadeTestPad = { mapping: 'standard', connected: true, axes: [0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [window.arcadeTestPad] })
  })
}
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
  await setPad(page, [button])
  await page.waitForTimeout(90)
  await setPad(page, [])
  await page.waitForTimeout(90)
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
    special = await center('.action-special')
  let live = new Map()
  return async (right, leap, burst, hit = true) => {
    const next = new Map()
    if (right) next.set(1, pad)
    if (hit) next.set(2, attack)
    if (leap) next.set(3, jump)
    if (burst) next.set(4, special)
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

test('finish the campaign through the cabinet controls and reopen the earned vault', async ({ page }, info) => {
  const guest = info.project.name === 'roxy-keyboard'
  const mode = guest ? 'keyboard' : info.project.name,
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  if (mode === 'gamepad') await installPad(page)
  const checkAudio = info.project.name === 'keyboard'
  if (checkAudio) await observeAudio(page)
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
    await padPress(page, 15)
    await padPress(page, 0)
  } else if (mode === 'touch') {
    await page.getByRole('button', { name: 'Start game' }).tap()
    await page.locator('[data-fighter="2"]').tap()
    await page.getByRole('button', { name: 'Hit the streets' }).tap()
  } else {
    await page.keyboard.press('Enter')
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
  if (checkAudio) await expect.poll(() => page.evaluate(() => window.cabinetAudioTest.state())).toBe('suspended')
  const remaining = await page.locator('.time-hud').innerText()
  await page.waitForTimeout(1100)
  expect(await page.locator('.time-hud').innerText()).toBe(remaining)
  if (mode === 'gamepad') await padPress(page, 0)
  else if (mode === 'touch') await page.getByRole('button', { name: 'Resume' }).tap()
  else await page.keyboard.press('Escape')
  const driveTouch = mode === 'touch' ? await touchDriver(page) : null
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 150)))
  if (checkAudio) {
    // Plant a foot before the jump-heavy combat routine repeatedly resets the walk cycle.
    await page.keyboard.down('ArrowRight')
    await page.clock.runFor(660)
    await page.keyboard.up('ArrowRight')
    expect(await page.evaluate(() => [...window.cabinetAudioTest.effects])).toContain('step')
  }
  if (mode === 'keyboard') await page.keyboard.down('j')
  let moved = false,
    tick = 0,
    lastClock = ''
  const stages = new Set(),
    bosses = new Set()
  while (tick * 0.2 < 420) {
    const screen = await page.evaluate(() => ({
      district: document.querySelector('.bezel span')?.textContent,
      walk: !!document.querySelector('.go,.district-intro'),
      boss: document.querySelector('.boss-meter span')?.textContent?.trim(),
      clock: document.querySelector('.time-hud')?.textContent,
      won: !!document.querySelector('.won'),
      lost: !!document.querySelector('.lost'),
    }))
    if (screen.won || screen.lost) break
    stages.add(screen.district)
    if (screen.boss) bosses.add(screen.boss)
    lastClock = screen.clock
    const jump = tick % 5 === 2,
      special = tick % 7 === 3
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
  await expect(page.getByRole('heading', { name: 'CITY SAVED!' })).toBeVisible()
  expect([...stages]).toEqual(['Voltage Row', 'Rustwater Docks', 'Switchyard Nine', 'The Mainframe'])
  expect([...bosses]).toEqual(['Foreman Marcos', 'Captain Crashtooth'])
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
    const sounds = await page.evaluate(() => [...window.cabinetAudioTest.effects])
    const requiredSounds = ['select', 'confirm', 'step', 'swing', 'jump', 'land', 'punch', 'kick', 'heavy', 'fall', 'special']
    expect(sounds).toEqual(expect.arrayContaining(requiredSounds))
    expect(sounds).not.toContain(undefined)
  }
  const resume = page.getByRole('link', { name: 'Download résumé' })
  const pdf = await page.request.get(await resume.getAttribute('href'))
  expect(pdf.ok()).toBeTruthy()
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-')
  await expect(page.getByRole('link', { name: 'felipe.s.kummer@gmail.com' })).toHaveAttribute(
    'href',
    'mailto:felipe.s.kummer@gmail.com',
  )
  await expect(page.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
    'href',
    'https://linkedin.com/in/felipe-kummer-dev',
  )
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/FsKummer')
  await page.clock.resume()
  await page.reload()
  await page.getByRole('button', { name: 'Open portfolio vault' }).click()
  await expect(resume).toBeVisible()
  expect(errors).toEqual([])
  console.log(fighter + ' cleared the four districts with ' + lastClock + ' on the game clock')
})
