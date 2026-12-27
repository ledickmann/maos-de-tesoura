import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { sql } from '../helpers/db.js'
import {
  API,
  blockCdn,
  chooseFirstTime,
  chooseProfessional,
  chooseService,
  dayButtons,
  deleteVisitors,
  rpc,
  step,
  timeButtons,
  trackVisitors,
} from './apoio.js'

const OFFLINE =
  'A agenda está fora do ar agora. O resto do site continua funcionando. Tente de novo em alguns minutos.'

let visitors

test.beforeEach(async ({ page }) => {
  await blockCdn(page)
  visitors = trackVisitors(page)
})

test.afterEach(() => deleteVisitors(visitors))

const confirmButton = (page) => page.getByRole('button', { name: 'Confirmar agendamento' })
const nameField = (page) => page.getByLabel('Seu nome')
const success = (page) => page.getByRole('heading', { level: 1, name: 'Horário marcado' })

// Vai até a etapa 4 com o primeiro horário livre
const reachLastStep = async (page, name = 'Ana') => {
  await page.goto('booking?servico=1')
  await chooseProfessional(page, 'João Silva')
  const time = await chooseFirstTime(page)
  await nameField(page).fill(name)
  return time
}

const bookOne = async (page) => {
  await reachLastStep(page)
  await confirmButton(page).click()
  await expect(success(page)).toBeVisible()
}

// Quantos agendamentos os visitantes deste teste têm no banco
const countBookings = () =>
  Number(
    sql(`select count(*) from public.bookings where visitor_id in ('${visitors.join("','")}');`)[0],
  )

const expectBelowHeader = async (page, locator) => {
  const header = await page.getByRole('banner').boundingBox()
  await expect
    .poll(async () => {
      const { y } = await locator.boundingBox()
      return y >= header.height && y < header.height + 60
    })
    .toBe(true)
}

test('da Home até "Horário marcado", e continua lá depois de recarregar', async ({
  page,
  isMobile,
}) => {
  const press = (locator) => (isMobile ? locator.tap() : locator.click())

  await page.goto('')
  await press(page.getByRole('link', { name: 'Agende um Horário' }))

  await expect(step(page, 1).getByRole('button')).toHaveText([
    /Corte Masculino\s*30 min\s*R\$\s25,00/,
    /Barba\s*20 min\s*R\$\s15,00/,
    /Corte \+ Barba\s*45 min\s*R\$\s35,00/,
    /Sobrancelha\s*15 min\s*R\$\s10,00/,
  ])
  await press(step(page, 1).getByRole('button', { name: 'Corte + Barba' }))
  if (isMobile) await expectBelowHeader(page, step(page, 2))

  await press(step(page, 2).getByRole('button', { name: 'Pedro Santos' }))
  await expect(timeButtons(page).first()).toBeVisible()
  if (isMobile) await expectBelowHeader(page, step(page, 3))

  const time = await timeButtons(page).first().innerText()
  await press(timeButtons(page).first())
  if (isMobile) await expectBelowHeader(page, step(page, 4))
  // A tela rola, mas o foco fica no botão tocado
  await expect(timeButtons(page).first()).toBeFocused()

  await nameField(page).fill('Ana')
  if (isMobile) await confirmButton(page).tap()
  else await nameField(page).press('Enter')

  await expect(success(page)).toBeVisible()
  await expect(page).toHaveURL(/\/booking\/confirmacao\/[0-9a-f-]{36}$/)

  const expectDetails = async () => {
    await expect(page.getByText('Demonstração: não há atendimento de verdade')).toBeVisible()
    await expect(page.getByRole('definition')).toHaveText([
      'Ana',
      'Corte + Barba',
      'Pedro Santos',
      /^(Segunda|Terça|Quarta|Quinta|Sexta|Sábado), \d+ de [a-zç]+$/,
      time,
      '45 minutos',
      /^R\$\s35,00$/,
    ])
  }
  await expectDetails()
  await page.reload()
  await expect(success(page)).toBeVisible()
  await expectDetails()

  // A próxima visita começa do zero
  await page.getByRole('contentinfo').getByRole('link', { name: 'Agendamento' }).click()
  await expect(page.locator('.step')).toHaveCount(1)
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0)
})

test('confirmação que não existe explica e oferece agendar de novo', async ({ page }) => {
  const calls = []
  page.on('request', (request) => {
    if (request.url().startsWith(API.replace('/**', ''))) calls.push(request.url())
  })

  // Sem sessão: nem cria usuário nem pergunta ao banco
  await page.goto(`booking/confirmacao/${randomUUID()}`)
  await expect(page.getByRole('heading', { name: 'Horário não encontrado' })).toBeVisible()
  await expect(page.getByText('marcado em outro aparelho')).toBeVisible()
  expect(calls).toEqual([])

  await page.getByRole('link', { name: 'Agendar de novo' }).click()
  await expect(page).toHaveURL(/\/booking$/)

  // Com sessão
  await bookOne(page)
  for (const id of [randomUUID(), 'abc']) {
    await page.goto(`booking/confirmacao/${id}`)
    await expect(page.getByRole('heading', { name: 'Horário não encontrado' })).toBeVisible()
  }
})

test('quem sai da tela enquanto confirma não é puxado de volta', async ({ page }) => {
  await page.route(rpc('book'), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await reachLastStep(page)
  await confirmButton(page).click()
  await page.getByRole('contentinfo').getByRole('link', { name: 'Contato' }).click()
  await page.getByLabel('Nome Completo').fill('Digitando')

  await expect(page.getByText('Horário marcado.')).toBeVisible()
  await expect(page).toHaveURL(/contato$/)
  await expect(page.getByLabel('Nome Completo')).toHaveValue('Digitando')
  expect(countBookings()).toBe(1)
})

test('dois toques rápidos em "Confirmar" criam um só', async ({ page }) => {
  await reachLastStep(page)
  await confirmButton(page).evaluate((button) => {
    button.click()
    button.click()
  })
  await expect(success(page)).toBeVisible()
  expect(countBookings()).toBe(1)
})

test('o terceiro horário mostra o limite', async ({ page }) => {
  await bookOne(page)
  await bookOne(page)
  await reachLastStep(page)
  await confirmButton(page).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Esta demonstração permite 2 horários por pessoa. Eles são apagados em até 7 dias.',
  )
  await expect(nameField(page)).toHaveValue('Ana')
  expect(visitors).toHaveLength(1)
  expect(countBookings()).toBe(2)
})

test('horário tomado por outra pessoa: avisa, recarrega e mantém o nome', async ({ page }) => {
  let startsAt
  page.on('request', (request) => {
    if (request.url() === rpc('book')) startsAt = request.postDataJSON().p_starts_at
  })
  const other = randomUUID()
  // Alguém marca entre a escolha e a confirmação
  await page.route(rpc('book'), async (route) => {
    sql(`insert into public.bookings
      (id, is_example, customer_name, service_id, professional_id, starts_at, ends_at)
      values ('${other}', true, 'Outra pessoa', 1, 1, '${startsAt}',
        '${startsAt}'::timestamptz + interval '30 minutes');`)
    await page.unroute(rpc('book'))
    await route.continue()
  })

  try {
    const time = await reachLastStep(page)
    await confirmButton(page).click()

    await expect(page.getByRole('alert')).toHaveText(
      'Alguém acabou de marcar esse horário. Escolha outro.',
    )
    await expect(timeButtons(page).first()).toBeVisible()
    await expect(timeButtons(page).getByText(time, { exact: true })).toHaveCount(0)
    await expect(step(page, 4)).toHaveCount(0)
    await expectBelowHeader(page, step(page, 3))
    await expect(step(page, 3)).toBeFocused()

    await chooseFirstTime(page)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(nameField(page)).toHaveValue('Ana')
    await confirmButton(page).click()
    await expect(success(page)).toBeVisible()
  } finally {
    sql(`delete from public.bookings where id = '${other}';`)
  }
})

test('horário que venceu e excesso de acessos têm texto próprio', async ({ page }) => {
  await page.route(rpc('book'), (route) =>
    route.fulfill({ status: 400, json: { code: 'P0001', message: 'INVALID_SLOT' } }),
  )
  await reachLastStep(page)
  await confirmButton(page).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Esse horário não está mais disponível. Escolha outro.',
  )
  await expect(timeButtons(page).first()).toBeVisible()

  await page.unroute(rpc('book'))
  await page.route(rpc('book'), (route) =>
    route.fulfill({ status: 429, json: { message: 'limite' } }),
  )
  await chooseFirstTime(page)
  await confirmButton(page).click()
  await expect(page.getByRole('alert')).toContainText(
    'Muita gente testando agora. Tente daqui a pouco',
  )
})

test('nome inválido: erro no campo, com foco, sem chamar o banco', async ({ page }) => {
  const calls = []
  page.on('request', (request) => {
    if (request.url() === rpc('book')) calls.push(request)
  })
  await reachLastStep(page, ' A ')
  await confirmButton(page).click()
  await expect(nameField(page)).toBeFocused()
  await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(nameField(page)).toHaveAccessibleDescription(/^Digite um nome de 2 a 40 letras\./)
  expect(calls).toHaveLength(0)

  await nameField(page).pressSequentially('na')
  await expect(nameField(page)).toHaveAttribute('aria-invalid', 'false')
  await expect(page.getByText('Digite um nome de 2 a 40 letras.')).toHaveCount(0)
})

test('trocar serviço, barbeiro ou dia limpa só a hora', async ({ page }) => {
  await reachLastStep(page)
  const pressed = (group) => group.and(page.locator('[aria-pressed="true"]'))
  const openDays = dayButtons(page).and(page.locator(':enabled'))

  // Dia
  const lastDay = openDays.last()
  await lastDay.click()
  const dayName = (await lastDay.innerText()).trim()
  await expect(pressed(timeButtons(page))).toHaveCount(0)
  await expect(step(page, 4)).toHaveCount(0)

  // Barbeiro: o dia continua
  await chooseFirstTime(page)
  await expect(nameField(page)).toHaveValue('Ana')
  await chooseProfessional(page, 'Carlos Oliveira')
  await expect(pressed(dayButtons(page))).toHaveText(dayName)
  await expect(pressed(timeButtons(page))).toHaveCount(0)
  await expect(step(page, 4)).toHaveCount(0)

  // Serviço: o barbeiro e o dia continuam
  await chooseFirstTime(page)
  await chooseService(page, 'Barba')
  await expect(pressed(dayButtons(page))).toHaveText(dayName)
  await expect(pressed(step(page, 2).getByRole('button'))).toContainText('Carlos Oliveira')
  await expect(pressed(timeButtons(page))).toHaveCount(0)

  // Tocar no mesmo barbeiro não apaga nada
  await chooseFirstTime(page)
  await chooseProfessional(page, 'Carlos Oliveira')
  await expect(pressed(timeButtons(page))).toHaveCount(1)
  await expect(nameField(page)).toHaveValue('Ana')

  // Pedro não faz barba
  await expect(step(page, 2).getByRole('button')).toHaveCount(2)
})

test('sete dias, com domingo e dias sem vaga desabilitados', async ({ page }) => {
  // Tira os horários do primeiro dia aberto, para ele parecer lotado
  await page.route(rpc('get_free_slots'), async (route) => {
    const response = await route.fetch()
    const slots = await response.json()
    await route.fulfill({
      response,
      json: slots.filter((slot) => slot.slice(0, 10) !== slots[0].slice(0, 10)),
    })
  })
  await page.goto('booking?servico=1')
  await chooseProfessional(page, 'João Silva')
  await expect(dayButtons(page)).toHaveCount(7)

  const sunday = dayButtons(page).filter({ hasText: 'Dom' })
  await expect(sunday).toHaveText(/^\s*Dom \d+\/\d+\s*Fechado\s*$/)
  await expect(sunday).toBeDisabled()
  await expect(dayButtons(page).filter({ hasText: 'Sem vaga' }).first()).toBeDisabled()

  const firstOpen = dayButtons(page).and(page.locator(':enabled')).first()
  await expect(firstOpen).toHaveAttribute('aria-pressed', 'true')

  await page.unroute(rpc('get_free_slots'))
  await page.route(rpc('get_free_slots'), (route) => route.fulfill({ json: [] }))
  await step(page, 2).getByRole('button', { name: 'Pedro Santos' }).click()
  await expect(
    page.getByText(
      'Todos os horários deste barbeiro estão ocupados. Escolha outro ou volte amanhã.',
    ),
  ).toBeVisible()
})

test('o link com serviço vale com a tela aberta, e voltar mantém as escolhas', async ({ page }) => {
  const chosen = step(page, 1).locator('[aria-pressed="true"]')
  const footer = page.getByRole('contentinfo')

  await page.goto('booking?servico=99')
  await expect(step(page, 1).getByRole('button')).toHaveCount(4)
  await expect(chosen).toHaveCount(0)

  await footer.getByRole('link', { name: 'Sobrancelha' }).click()
  await expect(chosen).toContainText('Sobrancelha')

  // Mesmo link outra vez, depois de escolher outro serviço
  await chooseService(page, 'Barba')
  await expect(chosen).toContainText('Barba')
  await footer.getByRole('link', { name: 'Sobrancelha' }).click()
  await expect(chosen).toContainText('Sobrancelha')

  await chooseService(page, 'Barba')
  await chooseProfessional(page, 'João Silva')
  const time = await chooseFirstTime(page)
  await nameField(page).fill('Ana')
  await step(page, 4).getByRole('link').click()
  await expect(page).toHaveURL(/\/privacidade$/)
  await page.goBack()
  await expect(chosen).toContainText('Barba')
  await expect(timeButtons(page).and(page.locator('[aria-pressed="true"]'))).toHaveText(time)
  await expect(nameField(page)).toHaveValue('Ana')
})

test('as outras páginas não chamam o banco, e ver horários não cria usuário', async ({ page }) => {
  const calls = []
  page.on('request', (request) => {
    if (request.url().startsWith(API.replace('/**', ''))) {
      calls.push(new URL(request.url()).pathname)
    }
  })
  for (const path of ['', 'servicos', 'about', 'contato', 'privacidade']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  }
  expect(calls).toEqual([])

  await reachLastStep(page)
  expect(new Set(calls)).toEqual(new Set(['/rest/v1/rpc/get_free_slots']))
})

test('com o banco fora, o site abre e o agendamento avisa sem perder as escolhas', async ({
  page,
}) => {
  await page.route(API, (route) => route.abort())
  for (const path of ['', 'servicos', 'about', 'contato', 'privacidade']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  }

  // Sem os horários
  await page.goto('booking?servico=1')
  await step(page, 2).getByRole('button', { name: 'João Silva' }).click()
  await expect(step(page, 3).getByRole('alert')).toContainText(OFFLINE)
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(2)
  await page.unroute(API)
  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(timeButtons(page).first()).toBeVisible()

  // Na hora de confirmar
  await chooseFirstTime(page)
  await nameField(page).fill('Ana')
  await page.route(API, (route) => route.abort())
  await confirmButton(page).click()
  await expect(step(page, 4).getByRole('alert')).toContainText(OFFLINE)
  await expect(nameField(page)).toHaveValue('Ana')
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(4)
  await page.unroute(API)
  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(success(page)).toBeVisible()
  expect(countBookings()).toBe(1)

  // Na confirmação
  await page.route(API, (route) => route.abort())
  await page.reload()
  await expect(page.getByRole('alert')).toContainText(OFFLINE)
  await page.unroute(API)
  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(success(page)).toBeVisible()
})

test('resposta perdida: grava, a resposta não chega, e a confirmação abre sem duplicar', async ({
  page,
}) => {
  let requests = 0
  await page.route(rpc('book'), async (route) => {
    requests += 1
    await route.fetch() // chega ao banco, mas o navegador fica sem resposta
  })
  await reachLastStep(page)
  const start = Date.now()
  await confirmButton(page).click()
  await expect(success(page)).toBeVisible({ timeout: 15_000 })
  expect(Date.now() - start).toBeGreaterThan(7500)
  expect(requests).toBe(1)
  expect(countBookings()).toBe(1)
})

test('usuário anônimo apagado, com a sessão ainda no aparelho, confirma mesmo assim', async ({
  page,
}) => {
  await bookOne(page)
  deleteVisitors(visitors)
  await bookOne(page)
  expect(visitors).toHaveLength(2)
  expect(countBookings()).toBe(1)
})
