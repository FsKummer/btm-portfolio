import { expect } from '@playwright/test'
import { verify } from '../../server/replay.ts'

// Verify the actual browser input stream with the production verifier.
// Never publish browser test data to the public ranking.
export async function postRun(page, names) {
  let result
  let attempts = 0
  await page.route('**/api/ranking**', (route) => {
    const request = route.request()
    if (request.method() === 'POST') {
      if (++attempts === 1) return route.fulfill({ status: 503, json: {} })
      result = verify(request.postDataJSON())
      return route.fulfill({ status: result ? 200 : 422, json: { saved: !!result } })
    }
    return route.fulfill({ json: { top: [result.entry], personal: { rank: 1, entry: result.entry } } })
  })
  await page.locator('.rank-launch').click()
  const dialog = page.getByRole('dialog')
  const submit = dialog.getByRole('button', { name: 'Post score', exact: true })
  await expect(submit).toBeDisabled()
  for (const [index, name] of names.entries()) await dialog.getByRole('textbox').nth(index).fill(name)
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('unavailable')
  await submit.click()
  await expect(dialog.locator('.rank-row.personal')).toHaveCount(1)
  expect(result.entry.names).toEqual(names)
  expect(result.entry.time).toBeGreaterThan(0)
  await expect(dialog.locator('.rank-list .position')).toHaveText('1')
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
}
