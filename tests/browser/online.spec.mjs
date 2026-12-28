import { expect, test } from '@playwright/test'
import { messages } from '../../src/game/i18n/index.ts'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const hero = (page, seat) => page.locator('.player-status[data-seat="' + seat + '"]')

// Route just the PeerServer discovery messages locally. Chromium still establishes
// an actual ordered WebRTC data channel between two isolated browser contexts.
function signaling() {
  const peers = new Map()
  return async (page) => {
    if (process.env.BRAWL_LIVE_SIGNAL) return
    await page.addInitScript(() => {
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(options) {
          super({ ...options, iceServers: [] })
        }
      }
    })
    await page.routeWebSocket('wss://0.peerjs.com/**', (socket) => {
      const id = new URL(socket.url()).searchParams.get('id')
      peers.set(id, socket)
      socket.onClose(() => peers.delete(id))
      socket.onMessage((raw) => {
        const message = JSON.parse(raw)
        if (!message.dst) return
        const target = peers.get(message.dst)
        if (target) target.send(JSON.stringify({ ...message, src: id }))
        else socket.send(JSON.stringify({ type: 'EXPIRE', src: message.dst }))
      })
      socket.send(JSON.stringify({ type: 'OPEN' }))
    })
  }
}

test('a player can cancel an invite, reject a broken link and still play solo', async ({ page }) => {
  await signaling()(page)
  await page.goto('/#join=incomplete')
  await expect(page.getByRole('alert')).toContainText('incomplete')
  await button(page, 'Return to title').click()
  expect(new URL(page.url()).hash).toBe('')
  await button(page, 'Online co-op').click()
  await button(page, 'Close dialog').click()
  await button(page, 'Start game').click()
  await button(page, 'Skip intro').click()
  await expect(page.locator('.team-roster')).toHaveCount(0)
  await expect(page.locator('.difficulty-label')).toContainText('72 enemies')
})

test('share a room across browsers, choose fighters, sync combat and pause, and leave', async ({
  page: host,
  browser,
}, info) => {
  const touch = info.project.name === 'touch'
  const pad = info.project.name === 'gamepad'
  const relay = info.project.name === 'roxy-keyboard'
  const lang = touch ? 'es-MX' : info.project.name === 'roxy-keyboard' ? 'pt-BR' : 'en'
  const t = messages[lang]
  const connect = signaling()
  const guest = await browser.newPage({
    hasTouch: touch,
    viewport: touch ? { width: 390, height: 844 } : { width: 1080, height: 760 },
  })
  const pages = [host, guest]
  const errors = []
  try {
    for (const page of pages) {
      page.on('pageerror', (e) => errors.push(e.message))
      await connect(page)
      if (relay)
        await page.addInitScript(() => {
          // Force the two browsers onto the real relay and track socket replacement.
          window.RTCPeerConnection = class extends RTCPeerConnection {
            constructor(options) {
              super({ ...options, iceTransportPolicy: 'relay', iceServers: [] })
            }
          }
          window.relays = []
          window.WebSocket = class extends WebSocket {
            constructor(url, protocols) {
              super(url, protocols)
              if (new URL(url).pathname !== '/api/relay') return
              window.relays.push(this)
              // The first message is a replay offset. The next comes from our teammate.
              let received = 0
              this.addEventListener('message', () => {
                if (++received === 2) this.synced = true
              })
            }
          }
        })
    }
    if (pad)
      await guest.addInitScript(() => {
        window.rumbles = []
        window.pad = {
          id: 'DualSense Wireless Controller',
          connected: true,
          mapping: 'standard',
          index: 0,
          axes: [0, 0],
          buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
          vibrationActuator: {
            async playEffect(_, options) {
              window.rumbles.push(options.duration)
            },
          },
        }
        Object.defineProperty(navigator, 'getGamepads', { value: () => [window.pad] })
      })
    await host.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (url) => {
            window.invite = url
          },
        },
      })
    })
    await host.goto('/')
    await button(host, 'Online co-op').click()
    await button(host, 'Copy invite link').click({ timeout: 15000 })
    const link = await host.evaluate(() => window.invite)
    expect(link).toMatch(/^https?:\/\/[^#]+#join=[0-9a-f]{32}$/)
    await guest.goto(link)
    if (lang !== 'en') await button(guest, touch ? 'Español (México)' : 'Português (Brasil)').click()
    await button(guest, t.online.join).click()
    await button(host, 'Skip intro').click({ timeout: 22000 })
    await button(host, 'hard').click()
    await host.locator('[data-fighter="2"]').click()
    await button(guest, t.story.skip).click()
    expect(new URL(guest.url()).hash).toBe('')
    await expect(button(guest, t.levels.hard)).toBeDisabled()
    await expect(button(guest, t.levels.hard)).toHaveAttribute('aria-pressed', 'true')
    await guest.keyboard.press('ArrowRight')
    await expect(host.locator('[data-fighter="2"] .team-tags b')).toHaveCount(2)
    await guest.locator('[data-fighter="3"]').click()
    await expect(host.locator('[data-fighter="3"] .team-tags')).toHaveText('2P')
    if (info.project.name === 'keyboard') {
      const third = await browser.newPage()
      try {
        await connect(third)
        await third.goto(link)
        await button(third, 'Join game').click()
        await expect(third.getByRole('alert')).toContainText('Both players', { timeout: 15000 })
      } finally {
        await third.close()
      }
    }
    await button(host, 'Ready up').click()
    await expect(guest.locator('.online-roster [data-seat="0"]')).toHaveAttribute('data-ready', 'true')
    await expect(host.locator('.health-bar')).toHaveCount(0)
    const blocked = Promise.withResolvers()
    if (info.project.name === 'keyboard') {
      await guest.route('**/assets/stages/*.webp', async (route) => {
        await blocked.promise
        await route.continue()
      })
    }
    await button(guest, t.online.lock).click()
    if (info.project.name === 'keyboard') {
      try {
        await expect(host.getByText(messages.en.online.loading)).toBeVisible()
        await expect(host.locator('.time-hud')).toHaveCount(0)
      } finally {
        blocked.resolve()
      }
    }
    for (const page of pages) {
      await expect(page.locator('.health-name')).toHaveText(['1PBrick', '2PRoxy'], { timeout: 30000 })
    }
    if (relay) {
      const before = await Promise.all(pages.map((page) => page.evaluate(() => window.relays.length)))
      await host.evaluate(() => window.relays.at(-1).close())
      await Promise.all(
        pages.map((page, i) =>
          page.waitForFunction(
            (count) => window.relays.length > count && window.relays.at(-1).synced,
            before[i],
            { timeout: 9000 },
          ),
        ),
      )
      // A slow reconnect can automatically pause either player's game.
      for (const resume of [button(host, 'Resume'), button(guest, t.resume)]) {
        if ((await resume.isVisible()) && (await resume.isEnabled())) await resume.click()
      }
      for (const page of pages) await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    if (touch) await guest.locator('.action-special').tap()
    else if (pad)
      await guest.evaluate(() => {
        window.pad.buttons[1].pressed = true
      })
    else await guest.keyboard.press('l')
    await expect(hero(host, 1).locator('.sp-meter')).toHaveText(/\ds/)
    await expect(hero(guest, 1).locator('.sp-meter')).toHaveText(/\ds/)
    await expect(hero(host, 0).locator('.sp-meter')).toHaveText('READY')
    if (pad) {
      await guest.evaluate(() => {
        window.pad.buttons[1].pressed = false
      })
      await expect.poll(() => guest.evaluate(() => window.rumbles.length)).toBeGreaterThan(0)
    }
    await host.keyboard.press('l')
    await expect(hero(guest, 0).locator('.sp-meter')).toHaveText(/\ds/)
    await guest.keyboard.press('p')
    await expect(button(host, 'Resume')).toBeDisabled()
    await expect(host.locator('.wait-partner')).toContainText('teammate')
    await button(guest, t.resume).click()
    await expect(host.getByRole('dialog')).toHaveCount(0)
    await host.keyboard.press('p')
    await expect(button(guest, t.resume)).toBeDisabled()
    await button(host, 'End run').click()
    await expect(guest.getByRole('alert')).toHaveText(t.online.lost)
    await button(guest, t.back).click()
    await button(guest, t.start).click()
    await button(guest, t.story.skip).click()
    expect(new URL(guest.url()).hash).toBe('')
    await expect(button(guest, t.levels.normal)).toHaveAttribute('aria-pressed', 'true')
    expect(errors).toEqual([])
  } finally {
    await guest.close()
  }
})
