import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { formatMoment, localDay, localTime, weekdayName } from '../../src/utils/dates.js'
import { sql } from '../helpers/db.js'
import { readIcs } from '../helpers/ics.js'
import { LOCAL_URL } from '../helpers/local.js'
import {
  blockCdn,
  chooseFirstTime,
  chooseProfessional,
  confirmButton,
  dayButtons,
  deleteVisitors,
  nameField,
  ownBarber,
  success,
  timeButtons,
  trackVisitors,
} from './apoio.js'

const LABEL = 'Exemplo do lembrete. Nada foi enviado.'
const MINUTE = 60_000

let visitors

test.beforeEach(async ({ page }) => {
  await blockCdn(page)
  visitors = trackVisitors(page)
})

test.afterEach(() => deleteVisitors(visitors))

const cards = (page) => page.getByRole('main').getByRole('listitem')
const button = (scope, name) => scope.getByRole('button', { name })
const calendar = (scope) => scope.getByRole('group', { name: 'Salvar no calendário' })
const googleLink = (scope) => calendar(scope).getByRole('link', { name: /^Google Agenda/ })
const fileLink = (scope) => calendar(scope).getByRole('link', { name: /^iPhone e outros/ })
const reminder = (page) => page.getByRole('figure', { name: LABEL })
const press = (locator, isMobile) => (isMobile ? locator.tap() : locator.click())

// No segundo dia com vaga: o primeiro horário de hoje pode estar a menos de 2 horas
const bookOne = async (page, { service = 1, name = 'Zulmira' } = {}) => {
  await page.goto(`booking?servico=${service}`)
  await chooseProfessional(page, ownBarber().name)
  await dayButtons(page).and(page.locator(':enabled')).nth(1).click()
  await chooseFirstTime(page)
  await nameField(page).fill(name)
  await confirmButton(page).click()
  await expect(success(page)).toBeVisible()
}

// O que está no banco para este visitante, com a duração do serviço
const saved = () =>
  sql(`select b.id || '|' || to_char(b.starts_at at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
      || '|' || to_char((b.starts_at + make_interval(mins => s.duration_min)) at time zone 'UTC',
        'YYYYMMDD"T"HH24MISS"Z"')
      || '|' || s.name || '|' || p.name
      || '|' || to_char(b.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    from public.bookings b
      join public.services s on s.id = b.service_id
      join public.professionals p on p.id = b.professional_id
    where b.visitor_id in ('${visitors.join("','")}') order by b.starts_at;`).map((line) => {
    const [id, start, end, service, professional, startsAt] = line.split('|')
    return { id, start, end, service, professional, startsAt }
  })

const downloadFile = async (page, link, isMobile) => {
  const [download] = await Promise.all([page.waitForEvent('download'), press(link, isMobile)])
  expect(download.suggestedFilename()).toBe('horario-maos-de-tesoura.ics')
  return readFileSync(await download.path(), 'utf8')
}

// O arquivo baixado e o link trazem o que está gravado, e nunca o nome da pessoa
const expectEvent = async (page, scope, booking, isMobile) => {
  const file = await downloadFile(page, fileLink(scope), isMobile)
  const event = readIcs(file)
  expect(event).toMatchObject({
    UID: `${booking.id}@maos-de-tesoura`,
    DTSTART: booking.start,
    DTEND: booking.end,
    SUMMARY: `Demonstração: ${booking.service}, Mãos de Tesoura`,
  })
  expect(event.LOCATION).toContain('demonstração, sem atendimento de verdade')
  expect(event.DESCRIPTION).toContain('não há atendimento de verdade')
  expect(event.DESCRIPTION).toContain(`Barbeiro: ${booking.professional}`)

  const href = await googleLink(scope).getAttribute('href')
  const url = new URL(href)
  expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    action: 'TEMPLATE',
    text: event.SUMMARY,
    dates: `${booking.start}/${booking.end}`,
    ctz: 'America/Sao_Paulo',
    details: event.DESCRIPTION,
    location: event.LOCATION,
  })

  expect(file.replaceAll('\r\n ', '')).not.toContain('Zulmira')
  expect(decodeURIComponent(href)).not.toContain('Zulmira')
}

// Reabre a tela com o relógio do aparelho a estes minutos do horário
const openAt = async (page, startsAt, minutesBefore) => {
  await page.clock.setFixedTime(new Date(Date.parse(startsAt) - minutesBefore * MINUTE))
  await page.reload()
}

test('Corte + Barba: o arquivo e o link têm 45 minutos e os dados do banco', async ({
  page,
  isMobile,
}) => {
  await bookOne(page, { service: 3 })
  const [booking] = saved()
  expect(booking.service).toBe('Corte + Barba')
  await expectEvent(page, page.getByRole('main'), booking, isMobile)

  await expect(googleLink(page)).toHaveAttribute('target', '_blank')
  await expect(googleLink(page)).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(fileLink(page)).toHaveAttribute('href', /^data:text\/calendar;charset=utf-8,/)

  // Em outra aba, sem tirar a pessoa da confirmação e sem ir ao Google de verdade
  await page
    .context()
    .route('https://calendar.google.com/**', (route) => route.fulfill({ body: '' }))
  const [tab] = await Promise.all([
    page.context().waitForEvent('page'),
    press(googleLink(page), isMobile),
  ])
  await expect(tab).toHaveURL(await googleLink(page).getAttribute('href'))
  await expect(success(page)).toBeVisible()
})

test('o botão principal continua à vista, acima dos do calendário', async ({ page }) => {
  await bookOne(page)
  const main = page.getByRole('link', { name: 'Ver como o barbeiro recebe' })
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(main).toBeInViewport({ ratio: 1 })
  const { y, height } = await main.boundingBox()
  expect((await calendar(page).boundingBox()).y).toBeGreaterThan(y + height)
})

test.describe('com o aparelho no Japão', () => {
  test.use({ timezoneId: 'Asia/Tokyo' })

  test('o evento, o balão e o "hoje" continuam certos', async ({ page, isMobile }) => {
    await bookOne(page)
    expect(await page.evaluate(() => new Date().getTimezoneOffset())).toBe(-540)
    const [booking] = saved()
    await expectEvent(page, page.getByRole('main'), booking, isMobile)
    await expect(reminder(page)).toContainText(`às ${localTime(booking.startsAt)}, com`)

    // 23h da véspera na barbearia: no Japão, já é o dia do horário
    const eve = new Date(Date.parse(`${localDay(booking.startsAt)}T02:00:00Z`))
    await page.clock.setFixedTime(eve)
    await page.reload()
    await expect(reminder(page)).toContainText('Seu horário é amanhã, ')
  })
})

test('o balão diz "amanhã", no dia diz "hoje" e, depois da hora, some', async ({ page }) => {
  await bookOne(page, { name: 'Ana' })
  const [{ startsAt }] = saved()
  const [firstName] = ownBarber().name.split(' ')
  const message = (when) =>
    `Oi, Ana! Seu horário é ${when}, ${weekdayName(localDay(startsAt))}, ` +
    `às ${localTime(startsAt)}, com ${firstName}. ` +
    'Responda 1 para confirmar ou 2 para remarcar.'

  const bubble = reminder(page).getByRole('paragraph')
  await expect(page.getByText(LABEL)).toBeVisible()
  await expect(bubble).toHaveText(message('amanhã'))
  // É a imagem de uma mensagem: nada nela se toca
  await expect(reminder(page).locator('a, button, [tabindex]')).toHaveCount(0)

  await openAt(page, startsAt, 1)
  await expect(bubble).toHaveText(message('hoje'))
  await expect(calendar(page)).toBeVisible()

  await openAt(page, startsAt, 0)
  await expect(success(page)).toBeVisible()
  await expect(page.getByText(LABEL)).toHaveCount(0)
  await expect(calendar(page)).toHaveCount(0)
})

test('com a tela deixada aberta, o balão acompanha o relógio', async ({ page }) => {
  await bookOne(page, { name: 'Ana' })
  const [{ startsAt }] = saved()
  await expect(reminder(page)).toContainText('Seu horário é amanhã, ')
  const comeBackAt = async (hoursBefore) => {
    await page.clock.setFixedTime(new Date(Date.parse(startsAt) - hoursBefore * 3_600_000))
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  }
  await comeBackAt(1)
  await expect(reminder(page)).toContainText('Seu horário é hoje, ')
  await comeBackAt(0)
  await expect(reminder(page)).toHaveCount(0)
  await expect(success(page)).toBeVisible()
})

test('mostrar o lembrete e baixar o arquivo não fazem nenhum pedido', async ({
  page,
  isMobile,
}) => {
  await bookOne(page)
  const calls = []
  page.on('request', (request) => {
    // O arquivo está no próprio endereço "data:", que não sai do aparelho
    if (request.method() !== 'OPTIONS' && !request.url().startsWith('data:')) {
      calls.push(request.url())
    }
  })
  await page.reload()
  await expect(reminder(page)).toBeVisible()
  await page.waitForLoadState('networkidle')
  // Ao banco, só a busca do agendamento, que já existia; ao Google, nada
  const toServers = calls.filter((url) => url.startsWith(LOCAL_URL) || url.includes('calendar.g'))
  expect(toServers).toEqual([expect.stringContaining('/rest/v1/bookings?')])

  calls.length = 0
  await downloadFile(page, fileLink(page), isMobile)
  await page.waitForTimeout(500)
  expect(calls).toEqual([])
  await expect(success(page)).toBeVisible()
})

test('em Meus horários, some durante a decisão e, remarcado, usa o novo horário', async ({
  page,
  isMobile,
}) => {
  await bookOne(page)
  await page.goto('meus-horarios')
  const card = cards(page).first()
  const [before] = saved()
  await expectEvent(page, card, before, isMobile)

  await button(card, /^Cancelar/).click()
  await expect(button(card, 'Cancelar horário')).toBeVisible()
  await expect(calendar(card)).toHaveCount(0)
  await button(card, 'Manter horário').click()
  await expect(calendar(card)).toBeVisible()

  await button(card, /^Remarcar/).click()
  await expect(timeButtons(page).first()).toBeVisible()
  await expect(calendar(card)).toHaveCount(0)
  await dayButtons(page).and(page.locator(':enabled')).nth(2).click()
  await timeButtons(page).last().click()
  await button(card, 'Confirmar novo horário').click()
  await expect(calendar(card)).toBeVisible()

  const [after] = saved()
  expect(after.id).toBe(before.id)
  expect(after.start).not.toBe(before.start)
  await expectEvent(page, card, after, isMobile)
})

test('com dois, cada cartão salva o seu, e o que passou não tem botões', async ({
  page,
  isMobile,
}) => {
  await bookOne(page)
  await bookOne(page, { service: 3 })
  await page.goto('meus-horarios')
  await expect(calendar(page)).toHaveCount(2)
  const bookings = saved()
  for (const [index, booking] of bookings.entries()) {
    const card = cards(page).nth(index)
    await expectEvent(page, card, booking, isMobile)
    // Para quem só ouve a tela, o nome diz de qual horário é
    const moment = formatMoment(booking.startsAt)
    await expect(googleLink(card)).toHaveAccessibleName(new RegExp(moment))
    await expect(fileLink(card)).toHaveAccessibleName(new RegExp(moment))
  }

  // Com menos de 2 horas, não dá mais para remarcar, mas ainda dá para salvar
  await openAt(page, bookings[0].startsAt, 119)
  await expect(cards(page).nth(0)).toContainText('Faltam menos de 2 horas.')
  await expect(calendar(cards(page).nth(0))).toBeVisible()

  await openAt(page, bookings[0].startsAt, 0)
  const past = cards(page).filter({ hasText: 'Este horário já passou' })
  await expect(past).toHaveCount(1)
  await expect(calendar(past)).toHaveCount(0)
  await expect(calendar(page)).toHaveCount(1)
})

test('o prazo venceu com a pergunta aberta: os botões do calendário voltam', async ({ page }) => {
  await bookOne(page)
  await page.goto('meus-horarios')
  await button(cards(page), /^Cancelar/).click()
  await page.route('**/rest/v1/rpc/cancel_booking', (route) =>
    route.fulfill({ status: 400, json: { code: 'P0001', message: 'TOO_LATE' } }),
  )
  await button(cards(page), 'Cancelar horário').click()
  await expect(page.getByText('Faltam menos de 2 horas.')).toBeFocused()
  await expect(calendar(cards(page))).toBeVisible()
})

test('pelo teclado, nas duas telas', async ({ page }) => {
  await bookOne(page)
  const [booking] = saved()
  const downloadByKey = async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.keyboard.press('Enter'),
    ])
    expect(readIcs(readFileSync(await download.path(), 'utf8')).DTSTART).toBe(booking.start)
  }

  await page.getByRole('main').getByRole('link', { name: 'Meus horários' }).focus()
  await page.keyboard.press('Tab')
  await expect(googleLink(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(fileLink(page)).toBeFocused()
  await downloadByKey()

  await page.goto('meus-horarios')
  await button(cards(page), /^Cancelar/).focus()
  await page.keyboard.press('Tab')
  await expect(googleLink(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(fileLink(page)).toBeFocused()
  await downloadByKey()
  await expect(fileLink(page)).toBeFocused()
})

test('a 320 px, com o maior nome possível, nada estoura, e os alvos têm 44 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await bookOne(page, { name: 'W'.repeat(40) })
  const expectFits = async (items) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    const main = await page.locator('.booking-container').boundingBox()
    for (const item of items) {
      const box = await item.boundingBox()
      expect(box.x).toBeGreaterThanOrEqual(main.x)
      expect(box.x + box.width).toBeLessThanOrEqual(main.x + main.width)
      expect(await item.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    }
    for (const link of [googleLink(page), fileLink(page)]) {
      const { width, height } = await link.boundingBox()
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
    }
  }
  const bubble = reminder(page).getByRole('paragraph')
  await expectFits([googleLink(page), fileLink(page), reminder(page), bubble])
  await page.goto('meus-horarios')
  await expect(calendar(page)).toBeVisible()
  await expectFits([googleLink(page), fileLink(page)])
})
