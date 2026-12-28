import { postRun } from './post-run.mjs'
import { expect, test } from '@playwright/test'

// Use identical names deliberately. The browser exposes each physical port separately.
async function controllers(page, count) {
  await page.addInitScript((count) => {
    window.pads = Array.from({ length: count }, (_, index) => ({
      id: 'DualSense Wireless Controller',
      index,
      connected: true,
      mapping: 'standard',
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      vibrationActuator: {
        async playEffect(_, { duration }) {
          window.pulses[index].push(duration)
        },
        async reset() {},
      },
    }))
    window.pulses = window.pads.map(() => [])
    window.drive = (port, buttons, right = false) => {
      const pad = window.pads[port]
      pad.axes[0] = Number(right)
      pad.buttons.forEach((b, i) => {
        b.pressed = buttons.includes(i)
        b.value = Number(b.pressed)
      })
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => window.pads })
  }, count)
}

async function press(page, port, button) {
  if (port === 'keyboard') return page.keyboard.press(button)
  for (const buttons of [[button], []]) {
    await page.evaluate(
      ([port, buttons]) => {
        window.drive(port, buttons)
        return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      },
      [port, buttons],
    )
  }
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const portOption = (page, seat, device) =>
  page.locator('.port-card[data-seat="' + seat + '"] [data-port="' + device + '"]')
const editor = (page, seat) => page.locator('.port-card[data-seat="' + seat + '"] .configure')
const status = (page, seat) => page.locator('.player-status[data-seat="' + seat + '"] .sp-meter')

test('both players can remap their own device, use it in a fight and recover a disconnect', async ({
  page,
}, info) => {
  const reversed = info.project.name === 'roxy-keyboard'
  const dual = ['gamepad', 'touch'].includes(info.project.name)
  const players = dual ? [0, 1] : reversed ? [0, 'keyboard'] : ['keyboard', 0]
  const keys = players.map((port, i) => (port === 'keyboard' ? ['f', 'g'][i] : [5, 7][i]))
  const labels = players.map((port, i) => (port === 'keyboard' ? ['F', 'G'][i] : ['R1', 'R2'][i]))
  const special = page.locator('[data-binding="special"]')
  await controllers(page, dual ? 2 : 1)
  await page.clock.install()
  const setup = async () => {
    await page.goto('/')
    if (dual) {
      await press(page, 0, 15)
      await press(page, 0, 0)
    } else {
      await button(page, 'Local co-op').click()
      if (reversed) await portOption(page, 1, 'keyboard').click()
    }
    for (const [seat, device] of players.entries()) {
      await expect(portOption(page, seat, device)).toHaveAttribute('aria-pressed', 'true')
    }
  }
  await setup()
  for (const [seat, port] of players.entries()) {
    await editor(page, seat).click()
    await special.click()
    // The other player's controller cannot bind this action.
    await press(page, players[1 - seat], players[1 - seat] === 'keyboard' ? 'h' : 6)
    await expect(special).toHaveAttribute('aria-pressed', 'true')
    await press(page, port, keys[seat])
    await expect(special.locator('kbd')).toHaveText(labels[seat])
    await button(page, 'Done').click()
  }
  await setup()
  await editor(page, 0).click()
  await expect(special.locator('kbd')).toHaveText(labels[0])
  await page.locator('.editor-devices [data-seat="1"]').click()
  await expect(special.locator('kbd')).toHaveText(labels[1])
  await button(page, 'Done').click()
  await button(page, 'Start co-op').click()
  await button(page, 'Skip intro').click()
  await press(page, players[1], players[1] === 'keyboard' ? 'ArrowLeft' : 14)
  await expect(page.locator('[data-fighter="0"] .team-tags b')).toHaveCount(2)
  await press(page, players[0], players[0] === 'keyboard' ? 'ArrowRight' : 15)
  await expect(page.locator('[data-fighter="1"] .team-tags b')).toHaveText('1P')
  await button(page, 'Hit the streets').click()
  await expect(page.locator('.health-bar')).toHaveCount(2)
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 200)))
  for (const [seat, port] of players.entries()) {
    if (port === 'keyboard') await page.keyboard.press(keys[seat])
    else await page.evaluate(([port, key]) => window.drive(port, [key]), [port, keys[seat]])
    await page.clock.runFor(100)
    await expect(status(page, seat)).toContainText('5s')
    if (!seat) {
      await expect(status(page, 1)).toHaveText(/ready/i)
      if (players[1] !== 'keyboard')
        expect(await page.evaluate((i) => window.pulses[i], players[1])).toEqual([])
    }
    if (port !== 'keyboard') {
      expect(await page.evaluate((i) => window.pulses[i], port)).toContain(seat === 0 ? 46 : 70)
      await page.evaluate((i) => window.drive(i, []), port)
    }
  }
  await page.clock.resume()
  await page.evaluate(() => {
    window.pads.at(-1).connected = false
  })
  await expect(page.getByRole('alert')).toContainText('Controller disconnected')
  await expect(button(page, 'Resume')).toHaveCount(0)
  if (dual) {
    await button(page, 'Player devices').click()
    await portOption(page, 1, 'keyboard').click()
    await button(page, 'Done').click()
  } else {
    await page.evaluate(() => {
      window.pads[0].connected = true
    })
  }
  await button(page, 'Resume').click()
  await page.keyboard.press('p')
  await button(page, 'End run').click()
  await button(page, 'Start game').click()
  await button(page, 'Skip intro').click()
  await expect(page.locator('.team-roster')).toHaveCount(0)
  await expect(page.locator('.difficulty-label')).toContainText('72 enemies')
  await expect(page.locator('.boss-bonus')).toHaveCount(0)
  await button(page, 'Hit the streets').click()
  await expect(page.locator('.health-bar')).toHaveCount(1)
})

async function clearCity(page, dual) {
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 200)))
  let fighting = 0
  let moving = false
  const districts = new Set()
  const bossHealth = new Set()
  if (!dual) await page.keyboard.down('j')
  for (let tick = 0; tick < 2100; tick++) {
    const { walk, stage, finished, bossMax } = await page.evaluate(() => ({
      walk: !!document.querySelector('.go,.district-intro'),
      stage: document.querySelector('.bezel span')?.textContent,
      bossMax: document.querySelector('.boss-meter [role="meter"]')?.getAttribute('aria-valuemax'),
      finished: !!document.querySelector('.rescue,.lost,.won'),
    }))
    if (finished) break
    districts.add(stage)
    if (bossMax) bossHealth.add(Number(bossMax))
    fighting = walk ? 0 : fighting + 1
    const jump = !walk && fighting % 7 === 0
    // Stagger the two specials to let the second fighter catch enemies getting back up.
    const fuse = fighting >= 8 && fighting % 4 === 0
    const volt = fighting % 4 === 1
    await page.evaluate(
      ({ dual, walk, jump, fuse, volt }) => {
        const swing = (special) => [2, ...(jump ? [0] : []), ...(special ? [1] : [])]
        if (dual) window.drive(0, swing(fuse), walk)
        window.drive(dual ? 1 : 0, swing(volt), walk)
      },
      { dual, walk, jump, fuse, volt },
    )
    if (!dual) {
      if (moving !== walk) {
        if (walk) await page.keyboard.down('ArrowRight')
        else await page.keyboard.up('ArrowRight')
      }
      if (jump) await page.keyboard.press('k')
      if (fuse) await page.keyboard.press('l')
    }
    moving = walk
    await page.clock.runFor(200)
  }
  await page.evaluate(() => window.pads.forEach((p) => window.drive(p.index, [])))
  await page.keyboard.up('ArrowRight')
  await page.keyboard.up('j')
  expect([...districts]).toEqual(['Voltage Row', 'Rustwater Docks', 'Switchyard Nine', 'The Mainframe'])
  expect([...bossHealth]).toEqual([338, 428])
  await expect(page.locator('.rescue .story-place')).toContainText('Fuse + Volt')
  await page.clock.resume()
  await button(page, 'Go home').click()
  await expect(page.getByRole('heading', { name: 'CITY SAVED!' })).toBeVisible()
  await postRun(page, ['Tina', 'Río'])
}

test('join from the keyboard-only lobby and play together', async ({ page }, info) => {
  const dual = ['gamepad', 'touch'].includes(info.project.name)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await controllers(page, dual ? 2 : 1)
  await page.clock.install()
  await page.goto('/')
  await page.evaluate(() => window.pads.forEach((p) => (p.connected = false)))
  await button(page, 'Local co-op').click()
  const start = button(page, 'Start co-op')
  await expect(start).toBeDisabled()
  await page.evaluate(() => {
    window.pads[0].connected = true
  })
  await expect(portOption(page, 1, 0)).toHaveAttribute('aria-pressed', 'true')
  if (dual)
    await page.evaluate(() => {
      window.pads[1].connected = true
    })
  await expect(start).toBeEnabled()
  await expect(portOption(page, 0, dual ? 0 : 'keyboard')).toHaveAttribute('aria-pressed', 'true')
  await expect(portOption(page, 1, dual ? 1 : 0)).toHaveAttribute('aria-pressed', 'true')
  await start.click()
  await button(page, 'Skip intro').click()
  const levels = page.locator('.difficulty-options button')
  for (const [i, count] of [72, 100, 128, 153].entries()) {
    await levels.nth(i).click()
    await expect(page.locator('.difficulty-label')).toContainText(
      count + ' enemies · Boss HP +' + 25 * (i + 1) + '%',
    )
  }
  await levels.nth(1).click()
  const campaign = info.project.name === 'keyboard' || info.project.name === 'gamepad'
  if (!campaign) await press(page, dual ? 1 : 0, 14)
  await button(page, 'Hit the streets').click()
  await expect(page.locator('.health-bar')).toHaveCount(2)
  if (campaign) await clearCity(page, dual)
  else {
    await expect(page.locator('.health-name')).toHaveText([/1P.*Fuse/, /2P.*Fuse/])
    await press(page, dual ? 1 : 0, 1)
    await expect(status(page, 1)).toContainText(/\ds/)
    await expect(status(page, 0)).toHaveText(/ready/i)
    await button(page, 'Enter fullscreen').click()
    const clock = await page.locator('.time-hud').boundingBox()
    const left = await page.locator('.fighter-hud').first().boundingBox()
    const right = await page.locator('.fighter-hud').last().boundingBox()
    expect(left.x + left.width).toBeLessThanOrEqual(clock.x)
    expect(clock.x + clock.width).toBeLessThanOrEqual(right.x)
    const pause = await button(page, 'Pause game').boundingBox()
    expect(right.x + right.width).toBeLessThanOrEqual(pause.x)
  }
  expect(errors).toEqual([])
})
