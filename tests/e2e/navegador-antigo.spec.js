import { expect, test } from '@playwright/test'
import {
  blockCdn,
  confirmButton,
  deleteVisitors,
  reachLastStep,
  success,
  trackVisitors,
} from './apoio.js'

let visitors

test.afterEach(() => deleteVisitors(visitors))

// Tira do navegador as funções que o iPhone com iOS 14 ou 15 ainda não tem
test('sem as funções novas do navegador: agendar, ver na agenda e cancelar', async ({ page }) => {
  await blockCdn(page)
  visitors = trackVisitors(page)
  const errors = []
  page.on('pageerror', ({ message }) => errors.push(message))
  await page.addInitScript(() => {
    for (const [target, names] of [
      [Object, ['hasOwn', 'groupBy']],
      [Array, ['fromAsync']],
      [Array.prototype, ['at', 'findLast', 'findLastIndex', 'toSorted', 'toReversed', 'with']],
      [String.prototype, ['at']],
      [AbortSignal, ['timeout', 'any']],
      [Crypto.prototype, ['randomUUID']],
      [Promise, ['withResolvers', 'try']],
      [window, ['structuredClone']],
    ]) {
      for (const name of names) delete target[name]
    }
  })

  const time = await reachLastStep(page)
  await confirmButton(page).click()
  await expect(success(page)).toBeVisible()

  await page.getByRole('link', { name: 'Ver como o barbeiro recebe' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Você marcou este' })).toContainText(
    time,
  )

  await page.goto('meus-horarios')
  await page.getByRole('button', { name: 'Remarcar' }).click()
  await expect(page.getByRole('group', { name: 'Horários livres' })).toBeVisible()
  await page.goto('meus-horarios')
  await page.getByRole('button', { name: /^Cancelar/ }).click()
  await page.getByRole('button', { name: 'Cancelar horário' }).click()
  await expect(
    page.getByRole('heading', { name: 'Nenhum horário marcado neste aparelho' }),
  ).toBeVisible()
  expect(errors).toEqual([])
})
