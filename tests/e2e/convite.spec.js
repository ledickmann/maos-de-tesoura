import { expect, test } from '@playwright/test'
import { getInviteLinks, SYNAPSE_LIVE } from '../../src/config/links.js'
import { bookableDays, currentWorkday, formatDay, weekday } from '../../src/utils/dates.js'
import { sql } from '../helpers/db.js'
import { LOCAL_URL } from '../helpers/local.js'
import {
  blockCdn,
  chooseProfessional,
  confirmButton,
  deleteVisitors,
  nameField,
  otherBarber,
  ownBarber,
  rpc,
  success,
  timeButtons,
  trackVisitors,
} from './apoio.js'

// Os endereços certos para cada posição do interruptor estão em tests/unit/links.test.js.
// Aqui vale o que está ligado, para trocar SYNAPSE_LIVE não exigir mudar este arquivo.
const { main, secondary } = getInviteLinks()
const external = [main, secondary].filter(Boolean)
const externalLabels = external.map(({ label }) => `${label} (abre em outra aba)`)
const BOTH_SIDES = 'Você acabou de usar os dois lados'
const BARBER_SIDE = 'Este é o lado de quem atende'

const AGENDA = rpc('get_day_agenda')
// A consulta dos agendamentos deste aparelho
const MY_BOOKINGS = `${LOCAL_URL}/rest/v1/bookings?**`

const routes = [
  '',
  'servicos',
  'booking',
  'booking/confirmacao/00000000-0000-4000-8000-000000000000',
  'meus-horarios',
  'agenda',
  'contato',
  'about',
  'privacidade',
  'rota-que-nao-existe',
]

let visitors

test.beforeEach(async ({ page }) => {
  await blockCdn(page)
  visitors = trackVisitors(page)
  // Todos os títulos que o convite chegou a mostrar nesta página
  await page.addInitScript(() => {
    window.inviteTitles = []
    new MutationObserver(() => {
      const title = document.querySelector('#convite')?.textContent.trim()
      if (title && title !== window.inviteTitles.at(-1)) window.inviteTitles.push(title)
    }).observe(document, { childList: true, subtree: true, characterData: true })
  })
})

test.afterEach(() => deleteVisitors(visitors))

const invite = (page) => page.locator('.owner-invite')
const inviteTitle = (page) => invite(page).getByRole('heading', { level: 2 })
const rows = (page) => page.locator('.day-rows').getByRole('listitem')
const own = (page) => rows(page).filter({ hasText: 'Você marcou este' })
const footer = (page) => page.getByRole('contentinfo')
const footerInvite = (page) => footer(page).locator('.footer-invite')
const sunday = () => bookableDays().find((day) => weekday(day) === 0)
const otherDay = (day) => bookableDays().find((value) => value !== day && weekday(value) !== 0)
const scrollWidth = (page) => page.evaluate(() => document.documentElement.scrollWidth)

const expectTitle = async (page, title) => {
  await expect(inviteTitle(page)).toHaveText(title)
  // Nunca apareceu outro antes
  expect(await page.evaluate(() => window.inviteTitles)).toEqual([title])
}

const expectExternal = async (link, { url }) => {
  await expect(link).toHaveAttribute('href', url)
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
}

// Marca pela tela e devolve o dia
const book = async (page) => {
  await page.goto('booking?servico=1')
  await chooseProfessional(page, ownBarber().name)
  await timeButtons(page).last().click()
  await nameField(page).fill('Ana')
  await confirmButton(page).click()
  await expect(success(page)).toBeVisible()
  return sql(
    `select (starts_at at time zone 'America/Sao_Paulo')::date from public.bookings where visitor_id = '${visitors[0]}';`,
  )[0]
}

const expectAfterAgenda = async (page, selector = '.day-rows') => {
  // No mesmo instante: a agenda pode estar rolando até o próprio horário
  const [agenda, box, bottom] = await page.evaluate(
    (selectors) =>
      selectors.map((item) => document.querySelector(item).getBoundingClientRect().toJSON()),
    [selector, '.owner-invite', 'footer'],
  )
  expect(box.y).toBeGreaterThan(agenda.y + agenda.height)
  expect(box.y + box.height).toBeLessThan(bottom.y)
  expect(box.x).toBeGreaterThanOrEqual(agenda.x)
  expect(box.x + box.width).toBeLessThanOrEqual(agenda.x + agenda.width + 1)
}

test('direto pelo rodapé: o lado de quem atende, com o botão que leva ao agendamento', async ({
  page,
}) => {
  await page.goto('contato')
  await footer(page).getByRole('link', { name: 'Lado do barbeiro (demonstração)' }).click()
  await expectTitle(page, BARBER_SIDE)
  await expect(invite(page).getByRole('listitem')).toHaveText([
    'O cliente marca sozinho pelo celular.',
    'Dois clientes nunca pegam o mesmo horário.',
    'O dia inteiro cabe em uma tela.',
  ])
  await expectAfterAgenda(page)
  // Só a agenda cria o visitante
  expect(visitors).toHaveLength(1)

  // Um botão laranja só, e nada repetido
  const links = invite(page).getByRole('link')
  await expect(links).toHaveText(['Agendar como cliente', ...externalLabels])
  await expect(links.first()).toHaveClass(/btn--primary/)
  await expect(links.nth(1)).toHaveClass(/btn--neutral/)
  for (const [index, target] of external.entries()) {
    await expectExternal(links.nth(index + 1), target)
  }

  await page.reload()
  await expectTitle(page, BARBER_SIDE)
  await links.first().click()
  await expect(page).toHaveURL(/\/maos-de-tesoura\/booking$/)
  await expect(invite(page)).toHaveCount(0)
})

test('depois de agendar: os dois lados, também em outro dia e com outro barbeiro', async ({
  page,
}) => {
  const day = await book(page)
  await page.getByRole('link', { name: 'Ver como o barbeiro recebe' }).click()
  await expect(own(page)).toBeInViewport({ ratio: 1 })
  await expectTitle(page, BOTH_SIDES)
  await expectAfterAgenda(page)
  // O convite não disputa a chegada com o próprio horário
  await expect(own(page)).toBeInViewport({ ratio: 1 })

  const links = invite(page).getByRole('link')
  await expect(links).toHaveText(externalLabels)
  await expect(links.first()).toHaveClass(/btn--primary/)
  await expectExternal(links.first(), main)

  // Trocando na própria tela e abrindo direto, onde a lista não tem o horário da pessoa
  await page
    .getByRole('group', { name: 'Barbeiro' })
    .getByRole('button', { name: otherBarber().name.split(' ')[0] })
    .click()
  await expect(own(page)).toHaveCount(0)
  await expectTitle(page, BOTH_SIDES)
  for (const query of [
    `barbeiro=${otherBarber().id}&dia=${day}`,
    `barbeiro=${ownBarber().id}&dia=${otherDay(day)}`,
    `barbeiro=${ownBarber().id}&dia=${sunday()}`,
  ]) {
    await page.goto(`agenda?${query}`)
    await expectTitle(page, BOTH_SIDES)
    await expect(own(page)).toHaveCount(0)
  }
  await page.reload()
  await expectTitle(page, BOTH_SIDES)
  expect(visitors).toHaveLength(1)

  // Sem nenhum agendamento, volta a ser o convite de quem só olhou
  sql(`delete from public.bookings where visitor_id = '${visitors[0]}';`)
  await page.reload()
  await expectTitle(page, BARBER_SIDE)
})

test('com a consulta lenta, a agenda não espera e o título já nasce certo', async ({ page }) => {
  const day = await book(page)
  let answer
  const hold = new Promise((resolve) => (answer = resolve))
  await page.route(MY_BOOKINGS, async (route) => {
    await hold
    await route.continue()
  })

  // Com o horário na lista, nem precisa da resposta
  await page.goto(`agenda?barbeiro=${ownBarber().id}&dia=${day}`)
  await expect(own(page)).toBeVisible()
  await expectTitle(page, BOTH_SIDES)

  await page.goto(`agenda?barbeiro=${otherBarber().id}&dia=${day}`)
  await expect(rows(page).first()).toBeVisible()
  await expect(invite(page)).toHaveCount(0)
  answer()
  await expectTitle(page, BOTH_SIDES)
})

test('se a consulta falhar, vale o convite de quem entrou direto, sem mostrar erro', async ({
  page,
}) => {
  const day = await book(page)
  await page.route(MY_BOOKINGS, (route) => route.abort())
  await page.goto(`agenda?barbeiro=${otherBarber().id}&dia=${day}`)
  await expect(rows(page).first()).toBeVisible()
  await expectTitle(page, BARBER_SIDE)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.notification')).toHaveCount(0)

  // Mas o horário da pessoa na tela vale mais que a falha
  await page.goto(`agenda?barbeiro=${ownBarber().id}&dia=${day}`)
  await expect(own(page)).toBeVisible()
  await expectTitle(page, BOTH_SIDES)
})

test('só depois da agenda: nem carregando, nem com erro', async ({ page }) => {
  let answer
  const hold = new Promise((resolve) => (answer = resolve))
  await page.route(AGENDA, async (route) => {
    await hold
    await route.abort()
  })
  await page.goto('agenda')
  await expect(page.getByText('Buscando a agenda...')).toBeVisible()
  await expect(invite(page)).toHaveCount(0)
  answer()
  await expect(page.getByRole('alert')).toContainText('A agenda está fora do ar agora.')
  await expect(invite(page)).toHaveCount(0)

  await page.unroute(AGENDA)
  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(rows(page).first()).toBeVisible()
  await expectTitle(page, BARBER_SIDE)
  await expectAfterAgenda(page)
})

test('trocando de dia com a rede lenta, o convite não some nem sobe', async ({ page }) => {
  await page.goto('agenda')
  await expect(inviteTitle(page)).toBeVisible()
  await page.route(AGENDA, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 900))
    await route.continue()
  })
  await page.getByRole('button', { name: 'Próximo dia' }).click()
  await expect(page.getByText('Buscando a agenda...')).toBeVisible()
  await expect(inviteTitle(page)).toHaveText(BARBER_SIDE)
  await expect(inviteTitle(page)).not.toBeInViewport()
  await expectAfterAgenda(page, '.day-content')
})

test('domingo: o convite vem depois do "Fechado"', async ({ page }) => {
  await page.goto(`agenda?barbeiro=2&dia=${sunday()}`)
  await expect(page.getByRole('heading', { name: formatDay(sunday()) })).toBeVisible()
  await expect(page.getByText('Fechado', { exact: true })).toBeVisible()
  await expectTitle(page, BARBER_SIDE)
  await expectAfterAgenda(page, '.day-closed')
})

test('a 320 px e pelo teclado, tudo cabe e se alcança', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`agenda?dia=${currentWorkday()}`)
  await expect(inviteTitle(page)).toBeVisible()
  expect(await scrollWidth(page)).toBe(320)

  const links = invite(page).getByRole('link')
  await rows(page).getByRole('button').last().focus()
  for (const link of [...(await links.all()), footer(page).getByRole('link', { name: 'GitHub' })]) {
    await page.keyboard.press('Tab')
    await expect(link.first()).toBeFocused()
    await expect(link.first()).toBeInViewport({ ratio: 1 })
  }
  for (const link of await links.all()) {
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44)
  }

  // De volta do rodapé, o link com foco não para atrás do header
  await page.setViewportSize({ width: 390, height: 664 })
  await links.last().focus()
  for (let index = 0; index < 8; index += 1) await page.keyboard.press('Tab')
  for (let index = 0; index < 8; index += 1) await page.keyboard.press('Shift+Tab')
  await expect(links.last()).toBeFocused()
  const header = await page.getByRole('banner').boundingBox()
  expect((await links.last().boundingBox()).y).toBeGreaterThanOrEqual(header.height)

  await links.first().focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/booking$/)
})

test('em todas as páginas, a linha do rodapé; com o Synapse fora do ar, nada dele', async ({
  page,
}) => {
  for (const path of routes) {
    await page.goto(path)
    await expect(page.locator('main h1')).toBeAttached()
    // Sair antes de o login responder deixaria no banco um visitante sem anotação
    if (path === 'agenda') await expect(inviteTitle(page)).toBeVisible()

    await expect(footerInvite(page)).toHaveText(
      'Site de demonstração. Quer algo assim para o seu negócio? (abre em outra aba)',
    )
    const link = footerInvite(page).getByRole('link', {
      name: 'Quer algo assim para o seu negócio?',
    })
    await expectExternal(link, main)
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44)

    if (SYNAPSE_LIVE) continue
    await expect(page.locator('a[href*="dlk-systems"]')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText(/synapse/i)
  }
})

test('a linha do rodapé não empurra nem cobre o que já estava lá', async ({ page }) => {
  await page.goto('privacidade')
  for (const width of [320, 390, 768, 968, 969, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await scrollWidth(page)).toBe(width)

    const bottom = page.locator('.footer-bottom')
    const items = [
      bottom.locator('.copyright'),
      footerInvite(page),
      bottom.getByRole('link', { name: 'Privacidade' }),
      page.locator('.ldk-traco'),
    ]
    const boxes = await Promise.all(items.map((item) => item.boundingBox()))
    const oneLine = width > 968
    for (const [index, box] of boxes.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      const before = boxes[index - 1]
      if (!before) continue
      // Lado a lado na tela larga, um embaixo do outro no resto; a assinatura, sempre embaixo
      if (oneLine && index < 3) expect(box.x).toBeGreaterThan(before.x + before.width)
      else expect(box.y).toBeGreaterThanOrEqual(before.y + before.height)
    }
    // Nenhum dos três quebra em duas linhas
    if (width >= 768) {
      expect(boxes[0].height).toBeLessThan(30)
      expect(boxes[1].height).toBeLessThan(50)
    }
  }
})
