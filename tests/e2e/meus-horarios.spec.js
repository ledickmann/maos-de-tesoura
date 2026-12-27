import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { formatDayShort, formatMoment, localDay, localTime } from '../../src/utils/dates.js'
import { sql } from '../helpers/db.js'
import {
  API,
  blockCdn,
  chooseFirstTime,
  chooseProfessional,
  confirmButton,
  dayButtons,
  deleteVisitors,
  nameField,
  ownBarber,
  reachLastStep,
  rpc,
  success,
  timeButtons,
  trackVisitors,
} from './apoio.js'

const OFFLINE = 'A agenda está fora do ar agora.'
const TOO_LATE = 'Faltam menos de 2 horas. Numa barbearia real, você ligaria para avisar.'
const SAVES = [rpc('cancel_booking'), rpc('reschedule')]

let visitors

test.beforeEach(async ({ page }) => {
  await blockCdn(page)
  visitors = trackVisitors(page)
})

test.afterEach(() => deleteVisitors(visitors))

const cards = (page) => page.getByRole('main').getByRole('listitem')
const button = (scope, name) => scope.getByRole('button', { name })
const content = (page) => page.getByRole('region', { name: 'Horários deste aparelho' })
const empty = (page) => page.getByRole('heading', { name: 'Nenhum horário marcado neste aparelho' })
const toast = (page, text) => page.locator('.notification').filter({ hasText: text })
const press = (locator, isMobile) => (isMobile ? locator.tap() : locator.click())

const slotButton = (page, startsAt) =>
  timeButtons(page).getByText(localTime(startsAt), { exact: true })
const openDay = (page, startsAt) =>
  dayButtons(page)
    .filter({ hasText: formatDayShort(localDay(startsAt)) })
    .click()

// O que está no banco para este visitante, em ordem de data
const saved = () =>
  sql(`select id || '|' || to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    from public.bookings where visitor_id in ('${visitors.join("','")}') order by starts_at;`).map(
    (line) => {
      const [id, startsAt] = line.split('|')
      return { id, startsAt }
    },
  )

// No segundo dia com vaga: o primeiro horário de hoje pode estar a menos de 2 horas
const bookOne = async (page, name = 'Ana') => {
  await page.goto('booking?servico=1')
  await chooseProfessional(page, ownBarber().name)
  await dayButtons(page).and(page.locator(':enabled')).nth(1).click()
  await chooseFirstTime(page)
  await nameField(page).fill(name)
  await confirmButton(page).click()
  await expect(success(page)).toBeVisible()
}

// Marca, abre Meus horários pela confirmação e devolve o que foi gravado
const bookAndOpen = async (page, name) => {
  await bookOne(page, name)
  await page.getByRole('main').getByRole('link', { name: 'Meus horários' }).click()
  await expect(cards(page)).toHaveCount(1)
  return saved()[0]
}

// Põe o horário a esta distância de agora, com um barbeiro que esteja livre
const moveTo = (id, distance) =>
  sql(`with target as (select now() + interval '${distance}' as at)
    update public.bookings b set starts_at = t.at, ends_at = t.at + interval '1 second',
      professional_id = (
        select p.id from public.professionals p where not exists (
          select 1 from public.bookings o where o.professional_id = p.id
            and tstzrange(o.starts_at, o.ends_at) @> t.at
        ) limit 1
      )
    from target t where b.id = '${id}';`)

// Conta os pedidos de verdade, sem o preflight
const countPosts = (page, url) => {
  const posts = []
  page.on('request', (request) => {
    if (request.url() === url && request.method() === 'POST') posts.push(request)
  })
  return posts
}

// O pedido chega ao banco, mas o navegador fica sem a resposta
const loseAnswer = (page, url, { times } = {}) =>
  page.route(
    url,
    async (route) => {
      if (route.request().method() === 'POST') await route.fetch()
      await route.abort()
    },
    { times },
  )

const openReschedule = async (page, card = cards(page).first()) => {
  await button(card, /^Remarcar/).click()
  await expect(timeButtons(page).first()).toBeVisible()
}

// Escolhe um horário em um dia depois do de bookOne e devolve o texto da escolha
const chooseLater = async (page) => {
  await dayButtons(page).and(page.locator(':enabled')).nth(2).click()
  await timeButtons(page).last().click()
  return page.getByText('Novo horário: ').innerText()
}

test('vazia: diz que não há nenhum, sem entrar nem perguntar ao banco', async ({
  page,
  isMobile,
}) => {
  const calls = []
  page.on('request', (request) => {
    if (request.url().startsWith(API.replace('/**', ''))) calls.push(request.url())
  })
  await page.goto('')
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByRole('banner').getByRole('link', { name: 'Meus horários' }).click()

  await expect(page).toHaveTitle('Meus horários | Mãos de Tesoura')
  await expect(empty(page)).toBeVisible()
  await expect(cards(page)).toHaveCount(0)
  expect(calls).toEqual([])

  await page.getByRole('main').getByRole('link', { name: 'Agendar horário' }).click()
  await expect(page).toHaveURL(/\/booking$/)
  await page.getByRole('contentinfo').getByRole('link', { name: 'Meus horários' }).click()
  await expect(empty(page)).toBeVisible()
  expect(calls).toEqual([])
})

test('remarcar muda a agenda do barbeiro e libera o horário antigo', async ({ page, isMobile }) => {
  const before = await bookAndOpen(page)
  const card = cards(page).first()
  await expect(card).toContainText(formatMoment(before.startsAt))
  await expect(card).toContainText(`Corte Masculino com ${ownBarber().name}`)
  await expect(card).toContainText(/Ana · R\$\s25,00/)

  await press(button(card, /^Remarcar/), isMobile)
  await expect(page.getByRole('group', { name: 'Remarcar' })).toBeFocused()
  await expect(card).toContainText(`Horário atual: ${formatMoment(before.startsAt)}`)
  // O dia já vem escolhido, mas o próprio horário não é uma opção
  await expect(dayButtons(page).and(page.locator('[aria-pressed="true"]'))).toHaveText(
    formatDayShort(localDay(before.startsAt)),
  )
  await expect(slotButton(page, before.startsAt)).toHaveCount(0)
  await expect(button(card, 'Confirmar novo horário')).toHaveCount(0)

  const choice = await chooseLater(page)
  await expect(button(card, 'Confirmar novo horário')).toBeInViewport({ ratio: 1 })
  await press(button(card, 'Confirmar novo horário'), isMobile)

  await expect(toast(page, 'Horário remarcado')).toBeVisible()
  const [after] = saved()
  expect(after.id).toBe(before.id)
  expect(after.startsAt).not.toBe(before.startsAt)
  await expect(page.getByRole('heading', { name: formatMoment(after.startsAt) })).toBeFocused()
  expect(choice).toBe(`Novo horário: ${formatMoment(after.startsAt)}`)
  await expect(button(card, /^Remarcar/)).toBeVisible()

  const openAgenda = (startsAt) =>
    page.goto(`agenda?barbeiro=${ownBarber().id}&dia=${localDay(startsAt)}`)
  const at = (startsAt) => cards(page).filter({ hasText: localTime(startsAt) })
  await openAgenda(after.startsAt)
  await expect(at(after.startsAt)).toContainText(/Você marcou este\s*Ana · Corte/)
  await openAgenda(before.startsAt)
  await expect(at(before.startsAt)).toContainText('Livre')
  await expect(page.getByText('Você marcou este')).toHaveCount(0)
})

test('cancelar pergunta antes, dá para voltar atrás, e o horário reaparece', async ({
  page,
  isMobile,
}) => {
  const { startsAt } = await bookAndOpen(page)
  const card = cards(page).first()

  await press(button(card, /^Cancelar/), isMobile)
  const question = page.getByRole('group', { name: /^Cancelar este horário\?/ })
  await expect(question).toBeFocused()
  await expect(question).toContainText(`${formatMoment(startsAt)}, com ${ownBarber().name}`)
  await press(button(card, 'Manter horário'), isMobile)
  await expect(button(card, /^Cancelar/)).toBeFocused()
  expect(saved()).toHaveLength(1)

  await press(button(card, /^Cancelar/), isMobile)
  await press(button(card, 'Cancelar horário'), isMobile)
  await expect(toast(page, `Horário cancelado: ${formatMoment(startsAt)}.`)).toBeVisible()
  await expect(empty(page)).toBeVisible()
  await expect(content(page)).toBeFocused()
  expect(saved()).toEqual([])

  await page.goto('booking?servico=1')
  await chooseProfessional(page, ownBarber().name)
  await openDay(page, startsAt)
  await expect(slotButton(page, startsAt)).toHaveCount(1)
})

test('com dois, cancelar um mantém o outro, com o foco na lista', async ({ page }) => {
  await bookOne(page, 'Ana')
  await bookOne(page, 'Bia')
  await page.goto('meus-horarios')
  await expect(cards(page)).toHaveCount(2)
  await expect(page.getByRole('main').getByRole('link', { name: /Agendar/ })).toHaveCount(0)
  const [first, second] = saved()
  await expect(cards(page).nth(0)).toContainText(formatMoment(first.startsAt))
  await expect(cards(page).nth(1)).toContainText(formatMoment(second.startsAt))

  await button(cards(page).nth(0), /^Cancelar/).click()
  await button(cards(page).nth(0), 'Cancelar horário').click()
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText(formatMoment(second.startsAt))
  await expect(content(page)).toBeFocused()
  await expect(page.getByRole('link', { name: 'Agendar outro horário' })).toBeVisible()
  expect(saved()).toEqual([second])
})

test('remarcar para depois do outro troca a ordem da lista', async ({ page }) => {
  await bookOne(page, 'Ana')
  await bookOne(page, 'Bia')
  await page.goto('meus-horarios')
  await openReschedule(page, cards(page).nth(0))
  await chooseLater(page)
  await button(page, 'Confirmar novo horário').click()
  await expect(cards(page).nth(1)).toContainText('Ana')
  await expect(cards(page).nth(1).getByRole('heading', { level: 2 })).toBeFocused()
})

test('a 2 horas ainda dá; faltando menos, o texto entra no lugar dos botões', async ({ page }) => {
  const { startsAt } = await bookAndOpen(page)
  const openAt = async (minutesBefore) => {
    await page.clock.setFixedTime(new Date(Date.parse(startsAt) - minutesBefore * 60_000))
    await page.reload()
    await expect(cards(page)).toHaveCount(1)
  }
  await openAt(120)
  await expect(button(cards(page), /^(Remarcar|Cancelar)/)).toHaveCount(2)
  await openAt(119)
  await expect(cards(page)).toContainText(TOO_LATE)
  await expect(button(cards(page), /./)).toHaveCount(0)

  await openAt(0)
  await expect(cards(page)).toContainText('Este horário já passou')
  await expect(cards(page)).not.toContainText(TOO_LATE)
  await expect(button(cards(page), /./)).toHaveCount(0)
})

test('o prazo vence com a tela aberta: o banco recusa, e o texto troca os botões', async ({
  page,
}) => {
  const { id } = await bookAndOpen(page)
  await button(cards(page), /^Cancelar/).click()
  moveTo(id, '1 hour 59 minutes')
  await button(cards(page), 'Cancelar horário').click()
  await expect(page.getByText(TOO_LATE)).toBeFocused()
  await expect(button(cards(page), /./)).toHaveCount(0)
  expect(saved()).toHaveLength(1)

  // Ao abrir os horários para remarcar
  moveTo(id, '1 day')
  await page.reload()
  await expect(button(cards(page), /^Remarcar/)).toBeVisible()
  moveTo(id, '1 hour 59 minutes')
  await button(cards(page), /^Remarcar/).click()
  await expect(page.getByText(TOO_LATE)).toBeFocused()

  // E com os horários já abertos
  moveTo(id, '1 day')
  await page.reload()
  await openReschedule(page)
  await chooseLater(page)
  moveTo(id, '1 hour 59 minutes')
  const [before] = saved()
  await button(page, 'Confirmar novo horário').click()
  await expect(page.getByText(TOO_LATE)).toBeFocused()
  expect(saved()).toEqual([before])
})

test('o que já passou fica no fim, sem botões', async ({ page }) => {
  await bookOne(page, 'Passada')
  await bookOne(page, 'Futura')
  moveTo(saved()[0].id, '-1 hour')
  await page.goto('meus-horarios')
  await expect(cards(page)).toHaveCount(2)
  await expect(cards(page).nth(0)).toContainText('Futura')
  await expect(button(cards(page).nth(0), /./)).toHaveCount(2)
  await expect(cards(page).nth(1)).toContainText(/Passada.*Este horário já passou/s)
  await expect(button(cards(page).nth(1), /./)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Agendar outro horário' })).toBeVisible()
})

test('marcado há dias: só oferece até o 6º dia depois de criado', async ({ page }) => {
  const { id } = await bookAndOpen(page)
  await openReschedule(page)
  await expect(dayButtons(page)).toHaveCount(7)
  await expect(page.getByText('Último dia para remarcar')).toHaveCount(0)

  sql(`update public.bookings set created_at = created_at - interval '3 days' where id = '${id}';`)
  await page.reload()
  await openReschedule(page)
  await expect(dayButtons(page)).toHaveCount(4)
  const lastDay = await dayButtons(page).last().innerText()
  await expect(page.getByText('Último dia para remarcar')).toContainText(
    `, ${lastDay.match(/(\d+)\//)[1]} de `,
  )
})

test('outro visitante não vê o horário', async ({ page, browser }) => {
  await bookAndOpen(page, 'Zulmira')
  const context = await browser.newContext()
  const other = await context.newPage()
  const otherVisitors = trackVisitors(other)
  try {
    await blockCdn(other)
    await other.goto('meus-horarios')
    await expect(empty(other)).toBeVisible()
    await bookOne(other, 'Bia')
    await other.goto('meus-horarios')
    await expect(cards(other)).toHaveCount(1)
    await expect(cards(other)).toContainText('Bia')
  } finally {
    await context.close()
    deleteVisitors(otherVisitors)
  }
})

test('o limite traz a esta tela e, com um cancelado, a mesma escolha é marcada', async ({
  page,
}) => {
  await bookOne(page)
  await bookOne(page)
  const time = await reachLastStep(page, 'Terceira')
  await confirmButton(page).click()
  await page.getByRole('alert').getByRole('link', { name: 'Cancelar em Meus horários' }).click()
  await expect(page).toHaveURL(/\/meus-horarios$/)
  await button(cards(page).nth(1), /^Cancelar/).click()
  await button(page, 'Cancelar horário').click()

  await page.getByRole('link', { name: 'Agendar outro horário' }).click()
  await expect(nameField(page)).toHaveValue('Terceira')
  await expect(timeButtons(page).and(page.locator('[aria-pressed="true"]'))).toHaveText(time)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await confirmButton(page).click()
  await expect(success(page)).toBeVisible()
  expect(saved()).toHaveLength(2)
})

test('horário tomado ao remarcar: avisa, recarrega e deixa escolher outro', async ({ page }) => {
  const before = await bookAndOpen(page)
  await openReschedule(page)
  await chooseLater(page)

  // Alguém marca entre a escolha e a confirmação
  const other = randomUUID()
  let taken
  await page.route(
    rpc('reschedule'),
    async (route) => {
      taken = route.request().postDataJSON().p_starts_at
      sql(`insert into public.bookings
        (id, is_example, customer_name, service_id, professional_id, starts_at, ends_at)
        values ('${other}', true, 'Outra pessoa', 1, ${ownBarber().id}, '${taken}',
          '${taken}'::timestamptz + interval '30 minutes');`)
      await route.continue()
    },
    { times: 1 },
  )
  try {
    await button(page, 'Confirmar novo horário').click()
    await expect(page.getByRole('alert')).toHaveText(
      'Alguém acabou de marcar esse horário. Escolha outro.',
    )
    await expect(page.getByRole('group', { name: 'Remarcar' })).toBeFocused()
    await expect(timeButtons(page).first()).toBeVisible()
    await expect(slotButton(page, taken)).toHaveCount(0)
    await expect(button(page, 'Confirmar novo horário')).toHaveCount(0)
    expect(saved()).toEqual([before])

    await timeButtons(page).last().click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await button(page, 'Confirmar novo horário').click()
    await expect(toast(page, 'Horário remarcado')).toBeVisible()
  } finally {
    sql(`delete from public.bookings where id = '${other}';`)
  }
})

test('cancelado em outra aba: remarcar avisa e atualiza a lista', async ({ page }) => {
  const { id } = await bookAndOpen(page)
  sql(`delete from public.bookings where id = '${id}';`)
  await button(cards(page), /^Remarcar/).click()
  await expect(toast(page, 'Esse horário não está mais neste aparelho.')).toBeVisible()
  await expect(empty(page)).toBeVisible()
  await expect(content(page)).toBeFocused()
})

test('servidor fora: avisa em cada passo, não afirma nada, e volta', async ({ page }) => {
  const before = await bookAndOpen(page)
  const alert = page.getByRole('alert')
  const cutOff = () => page.route(API, (route) => route.abort())
  const goBack = () => page.unroute(API)

  await cutOff()
  await page.reload()
  await expect(alert).toContainText(OFFLINE)
  await expect(empty(page)).toHaveCount(0)
  await goBack()
  await button(page, 'Tentar de novo').click()
  await expect(cards(page)).toHaveCount(1)
  await expect(content(page)).toBeFocused()

  // Cancelar: "Manter horário" não pode prometer o que não sabe, e a lista vem de novo
  await button(cards(page), /^Cancelar/).click()
  await cutOff()
  await button(page, 'Cancelar horário').click()
  await expect(alert).toContainText(`Não deu para confirmar o cancelamento. ${OFFLINE}`)
  await button(page, 'Manter horário').click()
  await expect(alert).toContainText(OFFLINE)
  await expect(cards(page)).toHaveCount(0)
  await goBack()
  await button(page, 'Tentar de novo').click()
  await expect(cards(page)).toHaveCount(1)

  // Remarcar: sem os horários e, depois, sem a gravação. A escolha continua lá.
  await cutOff()
  await button(cards(page), /^Remarcar/).click()
  await expect(alert).toContainText(OFFLINE)
  await goBack()
  await button(page, 'Tentar de novo').click()
  await expect(timeButtons(page).first()).toBeVisible()
  await expect(page.getByRole('group', { name: 'Remarcar' })).toBeFocused()
  await chooseLater(page)
  await cutOff()
  await button(page, 'Confirmar novo horário').click()
  await expect(alert).toContainText(`Não deu para confirmar a mudança. ${OFFLINE}`)
  expect(saved()).toEqual([before])

  // Com as barras do navegador, sobra menos tela: o aviso aparece junto do botão
  await page.setViewportSize({ width: page.viewportSize().width, height: 664 })
  await button(page, 'Confirmar novo horário').click()
  await expect(alert).toContainText('Não deu para confirmar a mudança.')
  await expect(alert).toBeInViewport({ ratio: 1 })
  await goBack()
  await button(page, 'Confirmar novo horário').click()
  await expect(toast(page, 'Horário remarcado')).toBeVisible()
  expect(saved()[0].startsAt).not.toBe(before.startsAt)
})

test('resposta perdida: remarcou e cancelou, e a tela diz isso', async ({ page }) => {
  const before = await bookAndOpen(page)
  await openReschedule(page)
  await chooseLater(page)
  await loseAnswer(page, rpc('reschedule'))
  await button(page, 'Confirmar novo horário').click()
  await expect(toast(page, 'Horário remarcado')).toBeVisible()
  const [after] = saved()
  expect(after.startsAt).not.toBe(before.startsAt)
  await expect(cards(page)).toContainText(formatMoment(after.startsAt))

  await loseAnswer(page, rpc('cancel_booking'), { times: 1 })
  const posts = countPosts(page, rpc('cancel_booking'))
  await button(cards(page), /^Cancelar/).click()
  await button(page, 'Cancelar horário').click()
  await expect(toast(page, 'Horário cancelado')).toBeVisible()
  await expect(empty(page)).toBeVisible()
  expect(posts).toHaveLength(2)
  expect(saved()).toEqual([])
})

test('gravou, mas nem a conferência respondeu: voltar mostra o que vale', async ({ page }) => {
  const before = await bookAndOpen(page)
  await openReschedule(page)
  await chooseLater(page)
  await loseAnswer(page, rpc('reschedule'))
  await page.route('**/rest/v1/bookings*', (route) => route.abort())
  await button(page, 'Confirmar novo horário').click()
  await expect(page.getByRole('alert')).toContainText('Não deu para confirmar a mudança.')
  await page.unroute('**/rest/v1/bookings*')
  await button(page, 'Manter horário').click()

  const [after] = saved()
  expect(after.startsAt).not.toBe(before.startsAt)
  await expect(cards(page)).toContainText(formatMoment(after.startsAt))
  await expect(button(cards(page), /^Remarcar/)).toBeVisible()
})

test('toque duplo grava uma vez só, com os botões ocupados', async ({ page }) => {
  for (const url of SAVES) {
    await page.route(url, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500))
      await route.continue()
    })
  }
  const [cancels, reschedules] = SAVES.map((url) => countPosts(page, url))
  const pressTwice = (name) =>
    button(page, name).evaluate((element) => {
      element.click()
      element.click()
    })
  await bookAndOpen(page)

  await openReschedule(page)
  await chooseLater(page)
  await pressTwice('Confirmar novo horário')
  await expect(button(page, 'Remarcando...')).toBeDisabled()
  await expect(button(page, 'Manter horário')).toBeDisabled()
  await expect(page.getByText('Remarcando seu horário')).toHaveAttribute('role', 'status')
  await expect(toast(page, 'Horário remarcado')).toHaveCount(1)
  expect(reschedules).toHaveLength(1)

  // Dois toques em "Cancelar" só abrem a pergunta
  await button(cards(page), /^Cancelar/).dblclick()
  await expect(button(page, 'Cancelar horário')).toBeVisible()
  await pressTwice('Cancelar horário')
  await expect(button(page, 'Cancelando...')).toBeDisabled()
  await expect(button(page, 'Manter horário')).toBeDisabled()
  await expect(toast(page, 'Horário cancelado')).toHaveCount(1)
  expect(cancels).toHaveLength(1)
})

test('quem sai da tela enquanto cancela é avisado onde estiver', async ({ page }) => {
  await bookAndOpen(page)
  await page.route(rpc('cancel_booking'), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800))
    await route.continue()
  })
  await button(cards(page), /^Cancelar/).click()
  await button(page, 'Cancelar horário').click()
  await page.getByRole('contentinfo').getByRole('link', { name: 'Contato' }).click()
  await expect(toast(page, 'Horário cancelado')).toBeVisible()
  await expect(page).toHaveURL(/contato$/)
  expect(saved()).toEqual([])
})

test('quem sai e volta no meio da gravação vê a lista já mudada', async ({ page }) => {
  await bookAndOpen(page)
  await page.route(rpc('reschedule'), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await openReschedule(page)
  await chooseLater(page)
  await button(page, 'Confirmar novo horário').click()
  const footer = page.getByRole('contentinfo')
  await footer.getByRole('link', { name: 'Contato' }).click()
  await expect(page).toHaveURL(/contato$/)
  await footer.getByRole('link', { name: 'Meus horários' }).click()
  await expect(toast(page, 'Horário remarcado')).toBeVisible()
  await expect(cards(page).getByRole('heading')).toHaveText(formatMoment(saved()[0].startsAt))
})

test('pelo teclado, do começo ao fim', async ({ page }) => {
  await bookAndOpen(page)
  const card = cards(page).first()
  const key = (name) => page.keyboard.press(name)

  await button(card, /^Remarcar/).focus()
  await key('Tab')
  await expect(button(card, /^Cancelar/)).toBeFocused()
  await key('Enter')
  await key('Tab')
  await expect(button(card, 'Cancelar horário')).toBeFocused()
  await key('Tab')
  await expect(button(card, 'Manter horário')).toBeFocused()
  await key('Escape')
  await expect(button(card, /^Cancelar/)).toBeFocused()

  await key('Shift+Tab')
  await key('Space')
  await expect(page.getByRole('group', { name: 'Remarcar' })).toBeFocused()
  await expect(timeButtons(page).first()).toBeVisible()
  await key('Tab')
  await expect(dayButtons(page).and(page.locator(':enabled')).first()).toBeFocused()
  await key('Escape')
  await expect(button(card, /^Remarcar/)).toBeFocused()

  await key('Enter')
  await expect(timeButtons(page).first()).toBeVisible()
  await timeButtons(page).last().focus()
  await key('Enter')
  await expect(timeButtons(page).last()).toBeFocused()
  await key('Tab')
  await expect(button(card, 'Confirmar novo horário')).toBeFocused()
  await key('Enter')
  await expect(card.getByRole('heading', { level: 2 })).toBeFocused()
  await key('Tab')
  await expect(button(card, /^Remarcar/)).toBeFocused()
})

test('a 320 px, com o maior nome possível, nada estoura, e os alvos têm 44 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await bookAndOpen(page, 'W'.repeat(40))
  const expectFits = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    const { x, width } = await cards(page).boundingBox()
    for (const item of await button(cards(page), /./).all()) {
      const box = await item.boundingBox()
      expect(box.x).toBeGreaterThanOrEqual(x)
      expect(box.x + box.width).toBeLessThanOrEqual(x + width)
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
  }
  await expectFits()
  await button(cards(page), /^Cancelar/).click()
  await expectFits()
  await button(page, 'Manter horário').click()
  await openReschedule(page)
  await chooseLater(page)
  await expectFits()
})

test('o menu do topo cabe em uma linha, com a fonte de verdade', async ({ page }) => {
  // A fonte do menu é larga: com a de reserva, o teste passaria à toa
  const font = readFileSync(new URL('./fontes/bungee-hairline.woff2', import.meta.url))
  const url = `data:font/woff2;base64,${font.toString('base64')}`
  await page.goto('contato')
  await page.addStyleTag({
    content: `@font-face { font-family: 'Bungee Hairline'; src: url(${url}); }`,
  })
  for (const width of [969, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const loaded = await page.evaluate(async () => {
      const [face] = await document.fonts.load('bold 16px "Bungee Hairline"')
      return face?.status
    })
    expect(loaded).toBe('loaded')

    const header = page.getByRole('banner')
    const links = await header.getByRole('link').all()
    expect(links).toHaveLength(7) // logo, cinco itens e o botão
    const boxes = []
    for (const link of links) {
      boxes.push(await link.boundingBox())
      // Uma linha de texto só, e sem cortar
      const lines = await link.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        const tops = [...range.getClientRects()].map(({ top }) => Math.round(top))
        return { count: new Set(tops).size, cut: element.scrollWidth > element.clientWidth }
      })
      if (link !== links[0]) expect(lines).toEqual({ count: 1, cut: false })
    }
    for (const [index, box] of boxes.entries()) {
      if (index === 0) continue
      const previous = boxes[index - 1]
      const gap = box.x - (previous.x + previous.width)
      // Folga maior ao lado do logo e do botão
      expect(gap).toBeGreaterThanOrEqual(index === 1 || index === 6 ? 16 : 7.5)
    }
    expect(boxes.at(-1).x + boxes.at(-1).width).toBeLessThanOrEqual(width)
    expect((await header.boundingBox()).height).toBe(89)
  }
})
