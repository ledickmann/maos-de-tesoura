import { expect, test } from '@playwright/test'
import { PROJECT_URL, SYNAPSE_LIVE } from '../../src/config/links.js'
import { blockCdn, deleteVisitors, trackVisitors } from './apoio.js'

// Os botões de agendar do conteúdo de cada página e o serviço que cada um leva
const bookingButtons = {
  '': [
    { name: 'Agende um Horário' },
    { name: 'Agendar', service: 1 },
    { name: 'Agendar', service: 2 },
    { name: 'Agendar', service: 3 },
    { name: 'Agendar Horário' },
  ],
  servicos: [
    { name: 'Agendar Agora', service: 1 },
    { name: 'Agendar Agora', service: 2 },
    { name: 'Agendar Agora', service: 3 },
    { name: 'Agendar Agora', service: 4 },
    { name: 'Ver Horários Disponíveis' },
  ],
  about: [{ name: 'Agendar Horário' }],
}

const footerServices = ['Corte Masculino', 'Barba', 'Corte + Barba', 'Sobrancelha']

const pages = [
  { path: '', title: 'Mãos de Tesoura', heading: 'Referência' },
  { path: 'servicos', title: 'Serviços | Mãos de Tesoura', heading: 'Nossos Serviços' },
  { path: 'about', title: 'Sobre | Mãos de Tesoura', heading: 'Nossa História' },
  { path: 'contato', title: 'Contato | Mãos de Tesoura', heading: 'Entre em Contato' },
  { path: 'privacidade', title: 'Privacidade | Mãos de Tesoura', heading: 'Privacidade' },
  {
    path: 'meus-horarios',
    title: 'Meus horários | Mãos de Tesoura',
    heading: 'Meus horários',
  },
  { path: 'agenda', title: 'Agenda do dia | Mãos de Tesoura', heading: 'Agenda do dia' },
]

const bookingUrl = (service) =>
  new RegExp(`/maos-de-tesoura/booking${service ? `\\?servico=${service}` : ''}$`)

const scrollY = (page) => page.evaluate(() => Math.round(window.scrollY))

// Sair antes de o login responder deixaria no banco um visitante sem anotação
const waitForAgenda = async (page, path) => {
  if (path !== 'agenda') return
  await expect(page.getByRole('main').getByText('Exemplo').first()).toBeVisible()
}

const scrollTo = async (page, top) => {
  // Numa máquina lenta, a página pode ainda estar sendo montada e não ter essa altura
  await expect
    .poll(async () => {
      await page.evaluate((y) => window.scrollTo(0, y), top)
      return scrollY(page)
    })
    .toBe(top)
}

let visitors

// Abrir a agenda cria um visitante
test.beforeEach(async ({ page }) => {
  await blockCdn(page)
  visitors = trackVisitors(page)
})

test.afterEach(() => deleteVisitors(visitors))

test.describe('botões de agendar', () => {
  for (const [path, buttons] of Object.entries(bookingButtons)) {
    test(`conteúdo de /${path}`, async ({ page }) => {
      await page.goto(path)
      const links = page.locator('main a[href*="/booking"]')
      await expect(links).toHaveCount(buttons.length)

      for (const [index, { name, service }] of buttons.entries()) {
        await expect(links.nth(index)).toHaveText(name)
        await links.nth(index).click()
        await expect(page).toHaveURL(bookingUrl(service))
        await page.goBack()
        await expect(links).toHaveCount(buttons.length)
      }
    })
  }

  for (const { path } of pages) {
    test(`cabeçalho e rodapé de /${path}`, async ({ page, isMobile }) => {
      await page.goto(path)
      await waitForAgenda(page, path)
      if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click()
      await page.getByRole('banner').getByRole('link', { name: 'Agendar Horário' }).click()
      await expect(page).toHaveURL(bookingUrl())
      await page.goBack()

      const footer = page.getByRole('contentinfo')
      await expect(footer.locator('a[href*="servico="]')).toHaveText(footerServices)
      for (const [index, name] of footerServices.entries()) {
        await footer.getByRole('link', { name, exact: true }).click()
        await expect(page).toHaveURL(bookingUrl(index + 1))
        await page.goBack()
        await expect(page).toHaveTitle(pages.find((item) => item.path === path).title)
      }
      await footer.getByRole('link', { name: 'Agendamento' }).click()
      await expect(page).toHaveURL(bookingUrl())
    })
  }

  test('o card da Home não é clicável, só o botão', async ({ page }) => {
    await page.goto('')
    await page.getByRole('heading', { name: 'Corte Masculino' }).click()
    await expect(page).toHaveURL(/\/maos-de-tesoura\/$/)

    await page.locator('main a[href$="servico=1"]').click()
    await expect(page).toHaveURL(bookingUrl(1))
    await expect(page.locator('.notification')).toHaveCount(0)
  })
})

test.describe('rolagem', () => {
  test('vai ao topo ao navegar e volta à posição no voltar', async ({ page }) => {
    await page.goto('')
    const link = page.locator('main a[href$="/about"]').last()
    await link.scrollIntoViewIfNeeded()
    const position = await scrollY(page)
    expect(position).toBeGreaterThan(1000)
    await link.click()
    await expect(page.getByRole('heading', { name: 'Nossa História' })).toBeVisible()
    await expect.poll(() => scrollY(page)).toBe(0)

    await page.goBack()
    await expect.poll(() => scrollY(page)).toBe(position)

    await page.getByRole('contentinfo').getByRole('link', { name: 'Contato' }).click()
    await expect(page.getByRole('heading', { name: 'Entre em Contato' })).toBeVisible()
    await expect.poll(() => scrollY(page)).toBe(0)
  })

  test('na Home, tocar no logo ou em Home leva ao topo', async ({ page, isMobile }) => {
    await page.goto('')
    const header = page.getByRole('banner')

    await scrollTo(page, 1500)
    await header.getByRole('link', { name: 'Mãos de Tesoura' }).click()
    await expect.poll(() => scrollY(page)).toBe(0)

    await scrollTo(page, 1500)
    if (isMobile) await header.getByRole('button', { name: 'Abrir menu' }).click()
    await header.getByRole('link', { name: 'Home' }).click()
    await expect.poll(() => scrollY(page)).toBe(0)
    if (isMobile) await expect(header.getByRole('button', { name: 'Abrir menu' })).toBeVisible()

    await scrollTo(page, 1500)
    await page.getByRole('contentinfo').getByRole('link', { name: 'Home' }).click()
    await expect.poll(() => scrollY(page)).toBe(0)
  })

  test('com menos movimento, sobe sem animar', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('')
    await scrollTo(page, 1500)
    // Sem animação, a posição já é 0 dois quadros depois do toque
    const position = await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      document.querySelector('header a').click()
      await frame()
      await frame()
      return window.scrollY
    })
    expect(position).toBe(0)
  })
})

test.describe('recarregar', () => {
  for (const { path, title, heading } of pages) {
    test(`/${path}`, async ({ page }) => {
      await page.goto(path)
      await waitForAgenda(page, path)
      const response = await page.reload()
      expect(response.status()).toBe(200)
      await expect(page).toHaveTitle(title)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    })
  }

  // As telas do agendamento têm testes próprios: aqui basta a rota certa abrir
  test('/booking e a confirmação', async ({ page }) => {
    await page.goto('booking?servico=1')
    expect((await page.reload()).status()).toBe(200)
    await expect(page).toHaveTitle('Agendamento | Mãos de Tesoura')
    await expect(page.locator('a[href$="#"]')).toHaveCount(0)

    await page.goto('booking/confirmacao/00000000-0000-4000-8000-000000000000')
    await page.reload()
    await expect(page).toHaveTitle('Seu horário | Mãos de Tesoura')
  })

  test('rota que não existe mostra a página 404', async ({ page }) => {
    await page.goto('rota-que-nao-existe')
    expect((await page.reload()).status()).toBe(404)
    await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible()
    await page.getByRole('link', { name: 'Voltar para Home' }).click()
    await expect(page).toHaveURL(/\/maos-de-tesoura\/$/)
  })
})

test.describe('nada sem função', () => {
  for (const path of [...pages.map((item) => item.path), 'rota-que-nao-existe']) {
    test(`/${path}`, async ({ page }) => {
      await page.goto(path)
      await expect(page.locator('main h1')).toBeAttached()
      await expect(page.locator('a[href$="#"], a:not([href])')).toHaveCount(0)

      await waitForAgenda(page, path)

      // Toca em cada botão da página: nenhum pode dizer que não funciona
      const buttons = page.locator('main button:enabled, footer button:enabled')
      // A conta é refeita a cada toque: na agenda, marcar um cliente troca dois botões por um
      for (let index = 0; index < (await buttons.count()); index += 1) {
        const button = buttons.nth(index)
        if (await button.isEnabled()) await button.click()
        await expect(page.locator('body')).not.toContainText(/não implementada/i)
      }
    })
  }

  test('serviços abrem e fecham os detalhes', async ({ page }) => {
    await page.goto('servicos')
    const [first] = await page.getByRole('button', { name: 'Ver Detalhes' }).all()
    await first.click()
    await expect(page.getByText('Orientações de cuidado')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ver Detalhes' })).toHaveCount(3)
    await page.getByRole('button', { name: 'Ver Menos' }).click()
    await expect(page.getByText('Orientações de cuidado')).toHaveCount(0)
  })
})

test.describe('quando o arquivo da próxima tela não vem', () => {
  const failure = (page) =>
    page.locator('.notification').filter({ hasText: 'Não deu para abrir a página.' })

  test('site publicado de novo com a aba aberta: o toque abre a tela mesmo assim', async ({
    page,
  }) => {
    await page.goto('')
    // O arquivo antigo não existe mais; aberto por inteiro, o site traz os novos
    let reopened = false
    page.on('request', (request) => (reopened ||= request.isNavigationRequest()))
    await page.route('**/assets/BookingView-*', (route) =>
      reopened ? route.continue() : route.fulfill({ status: 404, body: '' }),
    )
    await page.getByRole('main').getByRole('link', { name: 'Agende um Horário' }).click()
    await expect(page).toHaveURL(bookingUrl())
    await expect(page.getByRole('heading', { name: '1. Escolha o Serviço' })).toBeVisible()
    expect(reopened).toBe(true)
  })

  test('sem internet, avisa e fica onde está; com ela de volta, o toque funciona', async ({
    page,
    context,
  }) => {
    await page.goto('')
    const button = page.getByRole('main').getByRole('link', { name: 'Agende um Horário' })
    // Depois de cada toque sem resposta, o site confere se a internet voltou
    let checks = 0
    page.on('requestfailed', (request) => {
      if (request.url().endsWith('/maos-de-tesoura/')) checks += 1
    })
    await context.setOffline(true)
    await button.click()
    await expect(failure(page)).toBeVisible()
    await button.click()
    await expect.poll(() => checks).toBe(2)
    await expect(failure(page)).toHaveCount(1)
    await expect(page).toHaveURL(/\/maos-de-tesoura\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await context.setOffline(false)
    await button.click()
    await expect(page).toHaveURL(bookingUrl())
    await expect(page.getByRole('heading', { name: '1. Escolha o Serviço' })).toBeVisible()
  })

  test('se nem abrindo por inteiro vier, avisa uma vez, sem recarregar sem parar', async ({
    page,
  }) => {
    let openings = 0
    page.on('request', (request) => (openings += request.isNavigationRequest() ? 1 : 0))
    await page.route('**/assets/AboutView-*', (route) => route.fulfill({ status: 404, body: '' }))
    await page.goto('about')
    await expect(failure(page)).toBeVisible()
    await expect(page.getByRole('contentinfo')).toBeVisible()
    expect(openings).toBe(1)
  })
})

test('privacidade abre pelo rodapé e leva às issues do projeto', async ({ page }) => {
  await page.goto('contato')
  const footer = page.getByRole('contentinfo')
  await expect(footer.getByRole('link', { name: 'Instagram' })).toHaveCount(0)
  await expect(page.getByText('Street View')).toHaveCount(0)

  await footer.getByRole('link', { name: 'Privacidade' }).click()
  await expect(page).toHaveURL(/\/privacidade$/)
  await expect(page.getByText('o nome e o horário são apagados na hora')).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: 'Meus horários' })).toHaveAttribute(
    'href',
    /\/meus-horarios$/,
  )
  await expect(page.getByRole('link', { name: 'Pedir pelo GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/ledickmann/maos-de-tesoura/issues',
  )
  // As marcas e os bloqueios da agenda: o que é guardado, o prazo e quem vê
  await expect(page.getByRole('main').getByText(/"faltou"/)).toHaveCount(2)
  await expect(page.getByText('um horário que você bloqueou continua livre')).toBeVisible()
})

test('todo link do GitHub leva ao usuário certo', async ({ page }) => {
  await page.goto('contato')
  // Contato, ícone do rodapé e assinatura; com o Synapse fora do ar, também o convite do rodapé
  await expect
    .poll(() =>
      page.locator('a[href*="github.com"]').evaluateAll((links) => links.map(({ href }) => href)),
    )
    .toEqual([
      'https://github.com/ledickmann',
      'https://github.com/ledickmann',
      ...(SYNAPSE_LIVE ? [] : [PROJECT_URL]),
      'https://github.com/ledickmann',
    ])
})
