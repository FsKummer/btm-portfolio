import { expect, test } from '@playwright/test'
import { messages } from '../../src/game/i18n/index.ts'

const languages = { keyboard: 'en', touch: 'pt-BR', gamepad: 'en', 'roxy-keyboard': 'es-MX' }
const row = (index) => ({
  heroes: ['roxy', 'brick'],
  names: ['Luna 12345', 'Fábio_RA-2'],
  score: 50000 - index,
  time: 100000 + 1000 * index,
})

test('all-time ranks, filters, personal best beyond 100 and offline recovery', async ({ page }, info) => {
  const language = languages[info.project.name]
  const t = messages[language]
  await page.addInitScript(
    (language) =>
      localStorage.setItem('bitrot-brawl.cabinet.v1', JSON.stringify({ language, unlocked: true })),
    language,
  )
  const button = (name) => page.getByRole('button', { name, exact: true })
  let offline = true
  await page.route('**/api/ranking**', (route) => {
    if (offline) return route.abort()
    const q = new URL(route.request().url()).searchParams
    if (q.get('mode') !== 'coop' || q.get('difficulty') !== 'extreme')
      return route.fulfill({ json: { personal: null, top: [] } })
    return route.fulfill({
      json: { top: Array.from({ length: 100 }, (_, i) => row(i)), personal: { rank: 117, entry: row(116) } },
    })
  })
  await page.goto('/')
  await button(t.rank.menu).click()
  await expect(page.getByRole('alert')).toHaveText(t.rank.offline)
  offline = false
  await button(t.rank.retry).click()
  await expect(page.getByText(t.rank.empty)).toBeVisible()
  await button(t.rank.coop).click()
  await button(t.levels.extreme).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.rank-personal .position')).toHaveText('117')
  await expect(dialog.locator('.rank-list .rank-row')).toHaveCount(10)
  await expect(dialog.locator('.rank-list .rank-row').first()).toContainText('Fábio_RA-2')
  await expect(dialog.locator('.rank-list .rank-row').first()).toContainText('1:40')
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  for (let i = 0; i < 9; i++) await button(t.rank.next).click()
  await expect(dialog.locator('.rank-list .position').last()).toHaveText('100')
  await expect(button(t.rank.next)).toBeDisabled()
  await button(t.rank.prev).click()
  await expect(dialog.locator('.rank-list .position').last()).toHaveText('90')
  await button(t.close).click()
  await button(t.start).click()
  await button(t.story.skip).click()
  await expect(button(t.levels.normal)).toHaveAttribute('aria-pressed', 'true')
})
