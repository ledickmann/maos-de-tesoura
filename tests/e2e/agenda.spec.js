import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import {
  addDays,
  bookableDays,
  currentWorkday,
  formatDay,
  formatDayShort,
  localDay,
  weekday,
} from '../../src/utils/dates.js'
import { sql } from '../helpers/db.js'
import {
  API,
  blockCdn,
  chooseProfessional,
  confirmButton,
  dayButtons,
  deleteVisitors,
  nameField,
  ownBarber,
  rpc,
  success,
  timeButtons,
  trackVisitors,
} from './apoio.js'

const AGENDA = rpc('get_day_agenda')

let visitors

test.beforeEach(async ({ page }) => {
  await blockCdn(page)
  visitors = trackVisitors(page)
})

test.afterEach(() => deleteVisitors(visitors))

const today = () => bookableDays()[0]
const lastDay = () => bookableDays().at(-1)
const sunday = () => bookableDays().find((day) => weekday(day) === 0)

// Um dia útil com o seguinte também aberto. Fica no meio da janela, com seta dos dois lados.
const openPair = () => {
  const day = bookableDays().find(
    (value) => value > today() && [1, 2, 3, 4, 5].includes(weekday(value)),
  )
  return [day, addDays(day, 1)]
}

const heading = (page) => page.getByRole('heading', { level: 2 }).first()
const barber = (page, name) =>
  page.getByRole('group', { name: 'Barbeiro' }).getByRole('button', { name })
const previous = (page) => page.getByRole('button', { name: 'Dia anterior' })
const next = (page) => page.getByRole('button', { name: 'Próximo dia' })
const rows = (page) => page.getByRole('main').getByRole('listitem')
const examples = (page) => rows(page).filter({ hasText: 'Exemplo' })
const rowButtons = (page) => rows(page).getByRole('button')
const own = (page) => rows(page).filter({ hasText: 'Você marcou este' })
const scrollY = (page) => page.evaluate(() => Math.round(window.scrollY))

const expectChoice = async (page, name, day) => {
  await expect(barber(page, name)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('main [aria-pressed="true"]')).toHaveCount(1)
  await expect(heading(page)).toHaveText(formatDay(day))
}

// Os exemplos que o banco tem, como devem aparecer na tela
const expectExamples = async (page, professional, day) => {
  const expected = sql(`
    select to_char(b.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI') || ' ' || b.customer_name
      || ' · ' || case s.id when 1 then 'Corte' else s.name end || ' ' || b.customer_phone || ' Exemplo Atendido Faltou'
    from public.bookings b join public.services s on s.id = b.service_id
    where b.is_example and b.professional_id = ${professional}
      and (b.starts_at at time zone 'America/Sao_Paulo')::date = '${day}'
    order by b.starts_at;`)
  expect(expected.length).toBeGreaterThan(0)
  await expect
    .poll(async () =>
      (await examples(page).allInnerTexts()).map((text) => text.replace(/\s+/g, ' ')),
    )
    .toEqual(expected)
}

// O último horário do dia nasce fora da tela na agenda
const bookTime = async (page, name, choose) => {
  await page.goto('booking?servico=1')
  await chooseProfessional(page, ownBarber().name)
  const button = choose(timeButtons(page))
  const time = (await button.innerText()).trim()
  await button.click()
  await nameField(page).fill(name)
  await confirmButton(page).click()
  await expect(success(page)).toBeVisible()
  return time
}

const bookLastTime = (page, name) => bookTime(page, name, (buttons) => buttons.last())
const bookFirstTime = (page, name) => bookTime(page, name, (buttons) => buttons.first())

const openAsBarber = (page) => page.getByRole('link', { name: 'Ver como o barbeiro recebe' })

test('da confirmação à agenda em um toque, com o próprio horário à vista', async ({
  page,
  isMobile,
}) => {
  const time = await bookLastTime(page, 'Ana')
  await expect(openAsBarber(page)).toBeInViewport({ ratio: 1 })
  if (isMobile) await openAsBarber(page).tap()
  else await openAsBarber(page).click()

  const expectOwn = async () => {
    await expect(own(page)).toHaveText(
      new RegExp(`^${time}\\s*Você marcou este\\s*Ana · Corte\\s*Atendido\\s*Faltou$`),
    )
    await expect(own(page)).toHaveCSS('background-color', 'rgb(255, 245, 242)')
    await expect(own(page)).toHaveCSS('border-top-color', 'rgb(255, 123, 66)')
    // Inteiro na tela, abaixo do header e da barra do dia
    await expect
      .poll(async () => {
        const bar = await page.locator('.day-bar').boundingBox()
        const { y, height } = await own(page).boundingBox()
        return y >= bar.y + bar.height && y + height <= page.viewportSize().height
      })
      .toBe(true)
    // E o resumo do dia continua à vista
    await expect(page.getByText(/^Previsto R\$/)).toBeInViewport({ ratio: 1 })
  }
  await expectOwn()
  const startsAt = sql(
    `select starts_at from public.bookings where visitor_id = '${visitors[0]}';`,
  )[0]
  const day = localDay(startsAt)
  await expect(page).toHaveURL(
    new RegExp(`/agenda\\?barbeiro=${ownBarber().id}&dia=${day}&horario=[0-9a-f-]{36}$`),
  )
  await expectChoice(page, ownBarber().name.split(' ')[0], day)

  await page.reload()
  await expectOwn()
  expect(visitors).toHaveLength(1)

  await page.goBack()
  await expect(success(page)).toBeVisible()
})

test('com dois horários no mesmo dia, a tela vai ao que acabou de ser marcado', async ({
  page,
}) => {
  await bookFirstTime(page, 'Ana')
  const time = await bookLastTime(page, 'Ana')
  await openAsBarber(page).click()
  await expect(own(page)).toHaveCount(2)
  await expect(own(page).last()).toContainText(time)
  await expect(own(page).last()).toBeInViewport({ ratio: 1 })
})

test('o link do rodapé, dentro da agenda, também leva ao próprio horário', async ({ page }) => {
  // Sem query, a agenda abre em João, e quem marca com ele é o projeto celular
  test.skip(ownBarber().id !== 1, 'só vale para quem marcou com João')
  await bookLastTime(page, 'Ana')
  // A resposta chega no meio do que seria uma rolagem animada até o topo
  await page.route(AGENDA, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200))
    await route.continue()
  })
  const [, otherDay] = openPair()
  await page.goto(`agenda?barbeiro=2&dia=${otherDay}`)
  await expect(rows(page).first()).toBeVisible()
  await page.getByRole('link', { name: 'Lado do barbeiro (demonstração)' }).click()
  await expect(own(page)).toBeInViewport({ ratio: 1 })
})

test('a confirmação de um horário que já passou não oferece a agenda', async ({ page }) => {
  await bookFirstTime(page, 'Ana')
  await expect(openAsBarber(page)).toBeVisible()
  await page.clock.setFixedTime(new Date(`${addDays(lastDay(), 1)}T15:00:00Z`))
  await page.reload()
  await expect(success(page)).toBeVisible()
  await expect(openAsBarber(page)).toHaveCount(0)
})

test('outro visitante vê só "Reservado", e a resposta não traz mais nada', async ({
  page,
  browser,
}) => {
  const time = await bookLastTime(page, 'Zulmira')
  await openAsBarber(page).click()
  await expect(own(page)).toBeVisible()
  const [id, startsAt, endsAt] = sql(
    `select id, starts_at, ends_at from public.bookings where visitor_id = '${visitors[0]}';`,
  )[0].split('|')

  const context = await browser.newContext()
  const other = await context.newPage()
  const otherVisitors = trackVisitors(other)
  try {
    await blockCdn(other)
    const answer = other.waitForResponse(
      (response) => response.url() === AGENDA && response.request().method() === 'POST',
    )
    await other.goto(page.url())
    await expect(rows(other).filter({ hasText: time })).toHaveText(
      new RegExp(`^${time}\\s*Reservado$`),
    )
    await expect(own(other)).toHaveCount(0)
    await expect(other.locator('body')).not.toContainText('Zulmira')

    const body = await (await answer).text()
    expect(body).not.toContain('Zulmira')
    expect(body).not.toContain(id)
    expect(body).not.toContain(visitors[0])
    const line = JSON.parse(body).rows.find(
      (row) => Date.parse(row.starts_at) === Date.parse(startsAt),
    )
    expect(Object.keys(line).sort()).toEqual(['ends_at', 'kind', 'starts_at'])
    expect(line.kind).toBe('reserved')
    expect(Date.parse(line.ends_at)).toBe(Date.parse(endsAt))
  } finally {
    await context.close()
    deleteVisitors(otherVisitors)
  }
})

test('pelo rodapé; trocar barbeiro e dia, recarregar e voltar', async ({ page }) => {
  await page.goto('contato')
  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: 'Lado do barbeiro (demonstração)' })
    .click()
  await expect(page).toHaveURL(/\/agenda$/)
  await expect(page).toHaveTitle('Agenda do dia | Mãos de Tesoura')
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda do dia' })).toBeVisible()
  await expect(page.getByText('Demonstração', { exact: true })).toBeVisible()
  await expectChoice(page, 'João', currentWorkday())
  await expectExamples(page, 1, currentWorkday())
  expect(await scrollY(page)).toBe(0)

  // Uma visita que já começa no meio da janela
  const [day, following] = openPair()
  await page.goto('contato')
  await page.goto(`agenda?barbeiro=1&dia=${day}`)
  await expectExamples(page, 1, day)
  await barber(page, 'Pedro').click()
  await expect(page).toHaveURL(new RegExp(`/agenda\\?barbeiro=2&dia=${day}$`))
  await expectChoice(page, 'Pedro', day)
  await expectExamples(page, 2, day)

  // No meio da lista, trocar o dia não leva a tela ao topo
  await page.evaluate(() => window.scrollTo(0, 250))
  await next(page).click()
  await expect(page).toHaveURL(new RegExp(`/agenda\\?barbeiro=2&dia=${following}$`))
  await expectChoice(page, 'Pedro', following)
  await expectExamples(page, 2, following)
  expect(await scrollY(page)).toBe(250)
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    `Agenda de Pedro: ${formatDay(following)}`,
  )

  await page.reload()
  await expectChoice(page, 'Pedro', following)
  await expectExamples(page, 2, following)

  await previous(page).click()
  await expectChoice(page, 'Pedro', day)

  // O link do rodapé recomeça a agenda, do topo
  await page.getByRole('contentinfo').getByRole('link', { name: 'Lado do barbeiro' }).click()
  await expectChoice(page, 'João', currentWorkday())
  await expect.poll(() => scrollY(page)).toBe(0)
  await page.goBack()
  await expectChoice(page, 'Pedro', day)

  // As trocas não viram paradas no caminho de volta
  await page.goBack()
  await expect(page).toHaveURL(/\/contato$/)
})

test('o dia inteiro em blocos, sem buraco nem repetição', async ({ page }) => {
  const [day] = openPair()
  await page.goto(`agenda?barbeiro=2&dia=${day}`)
  await expectExamples(page, 2, day)

  // Cada linha vai até a seguinte: o livre dura 30 minutos, e o combo ocupa uma linha de 60
  const lines = (await rows(page).allInnerTexts()).map((text) => text.replace(/\s+/g, ' '))
  const starts = lines.map((line) => Number(line.slice(0, 2)) * 60 + Number(line.slice(3, 5)))
  expect(starts[0]).toBe(9 * 60)
  const lengths = { Livre: [], Corte: [], 'Corte + Barba': [] }
  for (const [index, line] of lines.entries()) {
    const kind = line.match(/Livre|Corte \+ Barba|Corte/)?.[0]
    lengths[kind]?.push((starts[index + 1] ?? 19 * 60) - starts[index])
  }
  expect(lengths.Livre.length).toBeGreaterThan(5)
  expect(new Set(lengths.Livre)).toEqual(new Set([30]))
  expect(new Set(lengths.Corte)).toEqual(new Set([30]))
  expect(new Set(lengths['Corte + Barba'])).toEqual(new Set([60]))
})

test('vai de hoje até o sexto dia, e domingo mostra "Fechado"', async ({ page }) => {
  await page.goto(`agenda?dia=${today()}`)
  await expectChoice(page, 'João', today())
  await expect(previous(page)).toBeDisabled()
  await previous(page).click({ force: true })
  await expectChoice(page, 'João', today())

  for (const day of bookableDays().slice(1)) {
    await next(page).click()
    await expectChoice(page, 'João', day)
  }
  await expect(page).toHaveURL(new RegExp(`dia=${lastDay()}$`))
  await expect(next(page)).toBeDisabled()
  await next(page).click({ force: true })
  await expectChoice(page, 'João', lastDay())

  await page.goto(`agenda?barbeiro=2&dia=${sunday()}`)
  await expect(page.getByText('Fechado', { exact: true })).toBeVisible()
  await expect(rows(page)).toHaveCount(0)
  await expect(page.getByText('Previsto')).toHaveCount(0)
  await expectChoice(page, 'Pedro', sunday())
})

test('barbeiro ou dia que não vale no endereço cai no padrão', async ({ page }) => {
  const [day] = openPair()
  for (const [query, name, expected] of [
    ['', 'João', currentWorkday()],
    [`?barbeiro=9&dia=${day}`, 'João', day],
    ['?barbeiro=abc&dia=abc', 'João', currentWorkday()],
    ['?barbeiro=2&dia=2020-01-01', 'Pedro', currentWorkday()],
    [`?barbeiro=2&dia=${addDays(today(), -1)}`, 'Pedro', currentWorkday()],
    [`?barbeiro=3&dia=${addDays(lastDay(), 1)}`, 'Carlos', currentWorkday()],
  ]) {
    await page.goto(`agenda${query}`)
    await expectChoice(page, name, expected)
    await expect(examples(page).first()).toBeVisible()
  }
})

test('aberta às 21h de segunda, mostra a terça com conteúdo', async ({ page }) => {
  // Só o relógio do navegador muda: o do banco continua no dia de verdade. Às terças, a
  // terça seguinte ainda não existe para o banco, e o pedido vai com a mesma terça, uma
  // semana antes. O dia que a tela pediu é conferido antes disso.
  const monday = bookableDays().find((day) => weekday(day) === 1)
  const tuesday = addDays(monday, 1)
  const asked = []
  await page.route(AGENDA, (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    const body = route.request().postDataJSON()
    asked.push(body.p_day)
    const p_day = body.p_day > lastDay() ? addDays(body.p_day, -7) : body.p_day
    return route.continue({ postData: { ...body, p_day } })
  })
  await page.clock.setFixedTime(new Date(`${monday}T21:00:00-03:00`))
  await page.goto('agenda')
  await expectChoice(page, 'João', tuesday)
  await expect(examples(page).first()).toBeVisible()
  expect(new Set(asked)).toEqual(new Set([tuesday]))

  // Segunda continua a um toque, com o dia que passou inteiro na lista
  await previous(page).click()
  await expectChoice(page, 'João', monday)
  await expectExamples(page, 1, monday)
  await expect(rows(page).first()).toContainText('09:00')
  await expect(rows(page).filter({ hasText: 'Livre' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /^Bloquear/ })).toHaveCount(0)
  await expect(previous(page)).toBeDisabled()
})

test('com a rede lenta, a resposta antiga não vence e a tela não pula', async ({ page }) => {
  const [day] = openPair()
  await page.goto(`agenda?barbeiro=1&dia=${day}`)
  await expectExamples(page, 1, day)
  await page.evaluate(() => window.scrollTo(0, 200))

  let pedroAnswered
  const pedro = new Promise((resolve) => (pedroAnswered = resolve))
  await page.route(AGENDA, async (route) => {
    const { p_professional } = route.request().postDataJSON() ?? {}
    await new Promise((resolve) => setTimeout(resolve, p_professional === 2 ? 2000 : 900))
    await route.continue()
    if (p_professional === 2) pedroAnswered()
  })
  // Direto no botão, porque o click() do Playwright rolaria a tela até ele
  await barber(page, 'Pedro').evaluate((button) => button.click())
  await barber(page, 'Carlos').evaluate((button) => button.click())

  // Enquanto não chega, some a lista do outro barbeiro
  await expect(page.getByText('Buscando a agenda...')).toBeInViewport()
  await expect(page.getByText('Previsto')).toHaveCount(0)
  await expect(rows(page)).toHaveCount(0)
  expect(await scrollY(page)).toBe(200)

  await expectExamples(page, 3, day)
  await pedro
  await page.waitForResponse(AGENDA)
  await page.waitForTimeout(200)
  await expectChoice(page, 'Carlos', day)
  await expectExamples(page, 3, day)
  expect(await scrollY(page)).toBe(200)
})

test('servidor fora: avisa, mantém barbeiro e dia, e volta', async ({ page }) => {
  const [day, following] = openPair()
  await page.route(API, (route) => route.abort())
  await page.goto(`agenda?barbeiro=3&dia=${day}`)
  const alert = page.getByRole('alert')
  await expect(alert).toContainText(
    'A agenda está fora do ar agora. O resto do site continua funcionando. Tente de novo em alguns minutos.',
  )
  await expectChoice(page, 'Carlos', day)
  await expect(page.getByText('Previsto')).toHaveCount(0)

  // Ainda fora: continua dando para trocar, e tentar de novo avisa outra vez
  await next(page).click()
  await expectChoice(page, 'Carlos', following)
  await expect(alert).toBeVisible()
  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(alert).toBeVisible()

  await page.unroute(API)
  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expectExamples(page, 3, following)
  await expect(alert).toHaveCount(0)
  await expectChoice(page, 'Carlos', following)
  await expect(page.getByRole('region', { name: formatDay(following) })).toBeFocused()
})

test('a 320 px, com o maior nome possível, nada estoura para o lado', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const [day] = openPair()
  await page.route(AGENDA, async (route) => {
    const response = await route.fetch()
    const agenda = await response.json().catch(() => null)
    if (!agenda) return route.fulfill({ response })
    const [first, second, ...others] = agenda.rows
    const own = { ...first, kind: 'own', customer_name: 'W'.repeat(40), service_id: 3 }
    const marked = { ...second, mark: 'attended' }
    await route.fulfill({ response, json: { ...agenda, rows: [own, marked, ...others] } })
  })
  await page.goto(`agenda?dia=${day}`)
  await expect(own(page)).toContainText('W · Corte + Barba')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const list = await page.getByRole('main').getByRole('list').boundingBox()
  for (const item of [...(await rows(page).all()), ...(await rowButtons(page).all())]) {
    const { x, width } = await item.boundingBox()
    expect(x + width).toBeLessThanOrEqual(list.x + list.width)
  }
  for (const button of await rowButtons(page).all()) {
    const { width, height } = await button.boundingBox()
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
  }
  // O resumo cabe em uma linha
  const { height } = await page.locator('.day-summary').boundingBox()
  expect(height).toBeLessThan(30)
})

test('pelo teclado, o foco fica onde a pessoa está', async ({ page }) => {
  await page.goto(`agenda?dia=${addDays(today(), 1)}`)
  await expectChoice(page, 'João', addDays(today(), 1))
  await barber(page, 'João').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expectChoice(page, 'Pedro', addDays(today(), 1))
  await expect(barber(page, 'Pedro')).toBeFocused()

  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(previous(page)).toBeFocused()
  await page.keyboard.press('Space')
  await expectChoice(page, 'Pedro', today())
  // Na ponta, a seta desabilita sem perder o foco
  await expect(previous(page)).toBeDisabled()
  await expect(previous(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(next(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expectChoice(page, 'Pedro', addDays(today(), 1))
  await expect(next(page)).toBeFocused()
})

test.describe('controle do dia', () => {
  const SET_MARK = rpc('set_mark')
  const SET_BLOCK = rpc('set_block')

  const openDay = async (page, day, professional = ownBarber().id) => {
    await page.goto(`agenda?barbeiro=${professional}&dia=${day}`)
    await expect(examples(page).first()).toBeVisible()
  }
  const free = (page) => rows(page).filter({ hasText: 'Livre' })
  const at = (page, time) => rows(page).filter({ hasText: time })
  const button = (row, name) => row.getByRole('button', { name })
  const timeOf = async (row) => (await row.innerText()).slice(0, 5)
  const press = (locator, isMobile) => (isMobile ? locator.tap() : locator.click())
  const summary = (page) => page.locator('.day-summary')
  const announcement = (page) => page.getByRole('main').getByRole('status')

  // Segura a resposta até o teste soltar. O preflight passa direto.
  const hold = async (page, url, answer = (route) => route.continue()) => {
    const requests = []
    let release
    const released = new Promise((resolve) => (release = resolve))
    await page.route(url, async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      requests.push(route.request().postDataJSON())
      await released
      await answer(route)
    })
    return { requests, release }
  }

  test('marcar, desfazer e bloquear continuam depois de recarregar, só para quem mexeu', async ({
    page,
    browser,
    isMobile,
  }) => {
    const [day] = openPair()
    await openDay(page, day)
    await expect(page.getByText('O que você mudar aqui aparece só para você.')).toHaveCount(1)

    await press(button(examples(page).nth(0), /faltou/), isMobile)
    await press(button(examples(page).nth(1), /foi atendido/), isMobile)
    await press(button(examples(page).nth(2), /faltou/), isMobile)
    await expect(button(examples(page).nth(2), /^Desfazer/)).toBeEnabled()
    await press(button(examples(page).nth(2), /^Desfazer/), isMobile)
    const time = await timeOf(free(page).last())
    await press(button(free(page).last(), `Bloquear o horário das ${time}`), isMobile)
    await expect(button(at(page, time), `Liberar o horário das ${time}`)).toBeEnabled()

    const expectChanges = async () => {
      await expect(examples(page).nth(0)).toHaveText(/Exemplo\s*Faltou\s*Desfazer\s*$/)
      await expect(examples(page).nth(1)).toHaveText(/Exemplo\s*Atendido\s*Desfazer\s*$/)
      await expect(examples(page).nth(2)).toHaveText(/Exemplo\s*Atendido\s*Faltou\s*$/)
      await expect(at(page, time)).toHaveText(new RegExp(`^${time}\\s*Bloqueado\\s*Liberar\\s*$`))
      await expect(summary(page)).toContainText('1 falta')
    }
    await expectChanges()
    await page.reload()
    await expectChanges()
    expect(visitors).toHaveLength(1)

    // O mesmo dia no agendamento, com a hora bloqueada ou não
    const openBooking = async (target) => {
      await target.goto('booking?servico=1')
      await chooseProfessional(target, ownBarber().name)
      await dayButtons(target)
        .filter({ hasText: formatDayShort(day) })
        .click()
      await expect(timeButtons(target).first()).toBeVisible()
      return timeButtons(target).getByText(time, { exact: true })
    }
    await expect(await openBooking(page)).toHaveCount(0)

    const context = await browser.newContext()
    const other = await context.newPage()
    const otherVisitors = trackVisitors(other)
    try {
      await blockCdn(other)
      await expect(await openBooking(other)).toHaveCount(1)
      await openDay(other, day)
      await expect(at(other, time)).toHaveText(new RegExp(`^${time}\\s*Livre\\s*Bloquear\\s*$`))
      await expect(button(rows(other), /^(Desfazer|Liberar)/)).toHaveCount(0)
      await expect(summary(other)).toContainText('0 faltas')
    } finally {
      await context.close()
      deleteVisitors(otherVisitors)
    }

    await openDay(page, day)
    await press(button(at(page, time), /^Liberar/), isMobile)
    await expect(button(at(page, time), /^Bloquear/)).toBeEnabled()
    await expect(await openBooking(page)).toHaveCount(1)
  })

  test('o resumo soma 2 cortes e 1 combo, e a falta sai do previsto na hora', async ({ page }) => {
    const [day] = openPair()
    const row = (kind, start, end, service, name) => ({
      kind,
      starts_at: `${day}T${start}:00-03:00`,
      ends_at: `${day}T${end}:00-03:00`,
      ...(service && { id: randomUUID(), service_id: service, customer_name: name, mark: null }),
    })
    const agenda = {
      opens_at: `${day}T09:00:00-03:00`,
      closes_at: `${day}T19:00:00-03:00`,
      rows: [
        row('example', '09:00', '09:30', 1, 'Rafael'),
        row('own', '10:00', '10:30', 1, 'Ana'),
        row('reserved', '11:00', '11:30'),
        row('example', '14:00', '15:00', 3, 'Bruno'),
      ],
    }
    await page.route(AGENDA, (route) => route.fulfill({ json: agenda }))
    const { requests, release } = await hold(page, SET_MARK, (route) =>
      route.fulfill({ status: 204 }),
    )
    await page.goto(`agenda?dia=${day}`)

    await expect(summary(page)).toHaveText(/^\s*3 clientes\s*0 faltas\s*Previsto R\$\s85,00\s*$/)
    await expect(page.getByText('+1 reservado por outros visitantes')).toBeVisible()
    await button(own(page), 'Marcar que Ana faltou, 10:00').click()
    // Antes da resposta do banco
    await expect(summary(page)).toHaveText(/^\s*3 clientes\s*1 falta\s*Previsto R\$\s60,00\s*$/)
    await expect(announcement(page)).toHaveText('Ana faltou')
    release()
    await button(own(page), 'Desfazer: Ana faltou, 10:00').click()
    await expect(summary(page)).toHaveText(/^\s*3 clientes\s*0 faltas\s*Previsto R\$\s85,00\s*$/)
    const id = agenda.rows[1].id
    await expect
      .poll(() => requests)
      .toEqual([
        { p_booking: id, p_status: 'no_show' },
        { p_booking: id, p_status: null },
      ])

    agenda.rows.push(row('reserved', '16:00', '16:30'))
    await page.reload()
    await expect(page.getByText('+2 reservados por outros visitantes')).toBeVisible()
  })

  test('se o banco gravou e só a resposta se perdeu, a agenda mostra o que ficou', async ({
    page,
  }) => {
    const [day] = openPair()
    await openDay(page, day)
    await page.route(SET_MARK, async (route) => {
      await route.fetch()
      await route.abort()
    })
    const first = examples(page).first()
    await button(first, /faltou/).click()
    await expect(page.getByRole('alert')).toContainText('Não deu para confirmar a mudança')
    await expect(first).toContainText(/Faltou\s*Desfazer/)
    await expect(summary(page)).toContainText('1 falta')
  })

  test('gravando, só a linha tocada espera; se falhar, ela volta e a tela avisa', async ({
    page,
  }) => {
    const [day] = openPair()
    await openDay(page, day)
    const { requests, release } = await hold(page, SET_MARK, (route) => route.abort())
    const [first, second] = await examples(page).all()
    const before = await summary(page).innerText()

    // Dois toques antes de a tela mudar
    await button(first, /faltou/).evaluate((element) => {
      element.click()
      element.click()
    })
    await expect(first).toHaveAttribute('aria-busy', 'true')
    await expect(button(first, /^Desfazer/)).toBeDisabled()
    await button(first, /^Desfazer/).click({ force: true })
    await expect(button(second, /faltou/)).toBeEnabled()
    await expect(summary(page)).toContainText('1 falta')
    expect(requests).toHaveLength(1)

    release()
    await expect(page.getByRole('alert')).toContainText(
      `Não deu para confirmar a mudança das ${await timeOf(first)}. A agenda está fora do ar agora.`,
    )
    await expect(first).toHaveText(/Exemplo\s*Atendido\s*Faltou\s*$/)
    await expect(first).toHaveAttribute('aria-busy', 'false')
    await expect(button(first, /faltou/)).toBeFocused()
    expect(await summary(page).innerText()).toBe(before)

    await page.unroute(SET_MARK)
    await button(first, /faltou/).click()
    await expect(button(first, /^Desfazer/)).toBeEnabled()
    await page.reload()
    await expect(first).toHaveText(/Exemplo\s*Faltou\s*Desfazer\s*$/)
  })

  test('toque duplo marca e não desfaz', async ({ page }) => {
    const [day] = openPair()
    await openDay(page, day)
    const time = await timeOf(free(page).last())
    await button(at(page, time), /^Bloquear/).dblclick({ delay: 60 })
    await expect(button(at(page, time), /^Liberar/)).toBeEnabled()
    await page.reload()
    await expect(at(page, time)).toContainText('Bloqueado')
  })

  test('horário tomado antes do bloqueio: avisa e mostra quem marcou', async ({ page }) => {
    const [, day] = openPair()
    await openDay(page, day)
    const time = await timeOf(free(page).last())
    const id = randomUUID()
    try {
      sql(`insert into public.bookings
        (id, is_example, customer_name, service_id, professional_id, starts_at, ends_at)
        values ('${id}', true, 'Outra pessoa', 1, ${ownBarber().id}, '${day}T${time}:00-03:00',
          '${day}T${time}:00-03:00'::timestamptz + interval '30 minutes');`)
      await button(at(page, time), /^Bloquear/).click()
      await expect(page.getByRole('alert')).toContainText(
        `A mudança das ${time} não foi salva. Alguém acabou de marcar esse horário. Escolha outro para bloquear.`,
      )
      await expect(at(page, time)).toContainText('Outra pessoa · Corte')
      await expect(at(page, time).getByRole('button').first()).toBeFocused()

      // E o contrário: o cliente sumiu da agenda antes da marca
      sql(`delete from public.bookings where id = '${id}';`)
      await button(at(page, time), /faltou/).click()
      // O aviso novo entra no lugar do antigo
      await expect(page.getByText('Esse cliente não está mais na agenda.')).toBeVisible()
      await expect(page.getByRole('alert')).toHaveCount(1)
      await expect(at(page, time)).toHaveText(new RegExp(`^${time}\\s*Livre\\s*Bloquear\\s*$`))
      await expect(button(at(page, time), /^Bloquear/)).toBeFocused()
    } finally {
      sql(`delete from public.bookings where id = '${id}';`)
    }
  })

  test('mudança feita enquanto a agenda se atualiza não some da tela', async ({ page }) => {
    const [day] = openPair()
    await openDay(page, day)
    // A resposta é lida antes da marca e só chega depois de ela ser gravada
    await page.route(AGENDA, async (route) => {
      const response = await route.fetch()
      await new Promise((resolve) => setTimeout(resolve, 1500))
      await route.fulfill({ response })
    })
    await page.route(SET_BLOCK, (route) =>
      route.fulfill({ status: 400, json: { code: 'P0001', message: 'INVALID_SLOT' } }),
    )
    const refreshed = page.waitForRequest(AGENDA)
    await button(free(page).last(), /^Bloquear/).click()
    await expect(page.getByRole('alert')).toContainText('Esse horário já passou.')
    await refreshed
    await button(examples(page).first(), /faltou/).click()

    const marked = /Faltou\s*Desfazer\s*$/
    await expect(examples(page).first()).toHaveText(marked)
    for (let count = 0; count < 2; count += 1) {
      await page.waitForResponse(AGENDA)
      await page.waitForTimeout(100)
      expect(await examples(page).first().textContent()).toMatch(marked)
    }
  })

  test('trocar de barbeiro no meio da gravação não mexe na tela nova', async ({ page }) => {
    const [day] = openPair()
    await openDay(page, day, 1)
    const { release } = await hold(page, SET_MARK)
    await button(examples(page).first(), /faltou/).click()
    await barber(page, 'Pedro').click()
    await expectExamples(page, 2, day)
    await expect(summary(page)).toContainText('0 faltas')

    // Volta antes do fim: a lista veio sem a marca e se acerta quando ela é gravada
    await barber(page, 'João').click()
    await expectExamples(page, 1, day)
    release()
    await expect(examples(page).first()).toHaveText(/Faltou\s*Desfazer\s*$/)
    await expect(summary(page)).toContainText('1 falta')
    await barber(page, 'Pedro').click()
    await expectExamples(page, 2, day)
  })

  test('pelo teclado: o foco passa ao botão que entra, e nada sai do lugar', async ({ page }) => {
    const [day] = openPair()
    await openDay(page, day)
    const row = examples(page).last()
    const size = await row.boundingBox()
    await button(row, /foi atendido/).focus()
    await page.keyboard.press('Tab')
    await expect(button(row, /faltou/)).toBeFocused()
    const position = await scrollY(page)
    await page.keyboard.press('Enter')
    await expect(button(row, /^Desfazer/)).toBeFocused()
    await expect(button(row, /^Desfazer/)).toBeEnabled()
    expect((await row.boundingBox()).height).toBe(size.height)
    await page.keyboard.press('Space')
    await expect(button(row, /faltou/)).toBeFocused()
    await expect(announcement(page)).toHaveText(/ sem marca$/)

    const time = await timeOf(free(page).last())
    const block = at(page, time).getByRole('button')
    await block.evaluate((element) => element.focus({ preventScroll: true }))
    await page.keyboard.press('Enter')
    await expect(block).toHaveText('Liberar')
    await expect(block).toBeFocused()
    await expect(announcement(page)).toHaveText(`${time} bloqueado`)
    expect(await scrollY(page)).toBe(position)
    await expect(block).toBeEnabled()
  })

  test('voltando pelo teclado, a barra presa não cobre o botão com foco', async ({ page }) => {
    const [day] = openPair()
    await openDay(page, day)
    await rowButtons(page).last().focus()
    const count = await rowButtons(page).count()
    for (let index = 1; index < count; index += 1) {
      await page.keyboard.press('Shift+Tab')
      const covered = await page.evaluate(() => {
        const bar = document.querySelector('.day-bar').getBoundingClientRect()
        return document.activeElement.getBoundingClientRect().top < bar.bottom
      })
      expect(covered).toBe(false)
    }

    // Passando pelas setas, chega aos barbeiros
    for (const name of ['Dia anterior', 'Carlos', 'Pedro', 'João']) {
      await page.keyboard.press('Shift+Tab')
      if (name === 'Dia anterior') await page.keyboard.press('Shift+Tab')
      const focused = page.getByRole('main').getByRole('button', { name })
      await expect(focused).toBeFocused()
      const header = await page.locator('.header-floating').boundingBox()
      expect((await focused.boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height)
    }
  })

  test('usuário apagado com a tela aberta: some o que era do anterior', async ({ page }) => {
    const [day] = openPair()
    await openDay(page, day)
    const [first, second] = await examples(page).all()
    await button(first, /faltou/).click()
    await expect(button(first, /^Desfazer/)).toBeEnabled()
    sql(`delete from auth.users where id = '${visitors[0]}';`)

    await button(second, /faltou/).click()
    await expect(first).toHaveText(/Atendido\s*Faltou\s*$/)
    await expect(second).toContainText(/Faltou\s*Desfazer/)
    await expect(summary(page)).toContainText('1 falta')
    expect(visitors).toHaveLength(2)
  })

  test('tela aberta de um dia para o outro: o toque leva ao dia que vale', async ({ page }) => {
    const [day, nextDay] = openPair()
    await page.clock.setFixedTime(new Date(`${day}T13:00:00Z`))
    await openDay(page, day)
    // O banco não está nesse dia: as respostas são as que ele daria no dia seguinte
    const answer = (message) => (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 400, json: { code: 'P0001', message } })
        : route.continue()
    await page.route(SET_MARK, answer('NOT_FOUND'))
    await page.route(AGENDA, (route) =>
      route.request().postDataJSON()?.p_day === day
        ? answer('INVALID_SLOT')(route)
        : route.continue(),
    )
    await page.clock.setFixedTime(new Date(`${nextDay}T13:00:00Z`))

    await button(examples(page).first(), /faltou/).click()
    await expectChoice(page, ownBarber().name.split(' ')[0], nextDay)
    await expectExamples(page, ownBarber().id, nextDay)
  })
})
