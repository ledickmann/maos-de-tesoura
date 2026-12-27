import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { blockCdn } from './apoio.js'

const CONTACT_REPLY =
  'Demonstração: sua mensagem não foi enviada. Num site real, ela chegaria ao dono.'
const NEWSLETTER_REPLY =
  'Demonstração: seu e-mail não foi enviado nem guardado. Num site real, você receberia as novidades da barbearia.'

const field = (page, label) => page.getByRole('main').getByLabel(label, { exact: true })
const send = (page) => page.getByRole('button', { name: 'Enviar Mensagem' }).click()
const subscribe = (page) => page.getByRole('button', { name: 'Inscrever' }).click()

const fillContact = async (page) => {
  await field(page, 'Nome Completo').fill('Ana Souza')
  await field(page, 'Email').fill('ana@exemplo.com')
  await field(page, 'Assunto').selectOption('outros')
  await field(page, 'Mensagem').fill('Gostaria de saber mais.')
}

const expectFieldError = async (input, message) => {
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(input).toHaveAccessibleDescription(new RegExp(message))
}

// Tudo o que sairia da página: pedidos à rede, abas novas e dados guardados no aparelho
const watchExits = (page) => {
  const exits = []
  page.context().on('request', (request) => exits.push(request.url()))
  page.context().on('page', () => exits.push('aba nova'))

  return async () => {
    // Tempo para um pedido atrasado aparecer
    await page.waitForTimeout(500)
    expect(exits).toEqual([])
    await expect(page).toHaveURL(/\/maos-de-tesoura\/contato$/)
    const stored = await page.evaluate(() => ({ ...localStorage, ...sessionStorage }))
    // O roteador guarda na aba só a rolagem de cada página, para o voltar
    const { 'vue-router:scroll': scroll = '{}', ...others } = stored
    expect(others).toEqual({})
    for (const position of Object.values(JSON.parse(scroll))) {
      expect(position).toEqual({ left: expect.any(Number), top: expect.any(Number) })
    }
    expect(await page.context().cookies()).toEqual([])
  }
}

test.beforeEach(async ({ page }) => {
  await blockCdn(page)
  await page.goto('contato')
  await page.waitForLoadState('networkidle')
})

test.describe('formulário de contato', () => {
  test('mostra os erros nos campos e leva o foco ao primeiro, à vista', async ({ page }) => {
    await send(page)
    await expectFieldError(field(page, 'Nome Completo'), 'pelo menos 2 caracteres')
    await expectFieldError(field(page, 'Email'), 'Email é obrigatório')
    await expectFieldError(field(page, 'Assunto'), 'Escolha um assunto')
    await expectFieldError(field(page, 'Mensagem'), 'pelo menos 10 caracteres')

    const name = field(page, 'Nome Completo')
    await expect(name).toBeFocused()
    // O cabeçalho fixo e o aviso não podem cobrir o campo
    const notice = await page.locator('.notification').boundingBox()
    expect((await name.boundingBox()).y).toBeGreaterThan(notice.y + notice.height)
  })

  test('sem assunto, não envia e vai ao assunto', async ({ page }) => {
    await fillContact(page)
    await field(page, 'Assunto').selectOption('')
    await send(page)
    await expectFieldError(field(page, 'Assunto'), 'Escolha um assunto')
    await expect(field(page, 'Assunto')).toBeFocused()
    await expect(page.getByText(CONTACT_REPLY)).toHaveCount(0)
  })

  test('e-mail errado mostra o erro no campo', async ({ page }) => {
    await fillContact(page)
    await field(page, 'Email').fill('ana@')
    await send(page)
    await expectFieldError(field(page, 'Email'), 'Email inválido')
    await expect(field(page, 'Email')).toBeFocused()
  })

  test('avisa ao passar de 500 caracteres, sem cortar o texto', async ({ page }) => {
    await fillContact(page)
    const message = field(page, 'Mensagem')
    const counter = page.locator('.character-count')

    await message.fill('a'.repeat(501))
    await expect(message).toHaveValue('a'.repeat(501))
    await expect(counter).toHaveText('501/500 caracteres (1 a mais)')
    await send(page)
    await expectFieldError(message, 'no máximo 500 caracteres')
    await expect(message).toBeFocused()

    await message.fill('a'.repeat(500))
    await expect(counter).toHaveText('500/500 caracteres')
    await send(page)
    await expect(page.getByText(CONTACT_REPLY)).toBeVisible()
    // O aviso de erro da tentativa anterior não fica ao lado da resposta
    await expect(page.locator('.notification--error')).toHaveCount(0)
  })

  test('responde na página que nada foi enviado, sem pedido nem espera', async ({ page }) => {
    await fillContact(page)
    const expectNoExits = watchExits(page)
    await send(page)

    const reply = page.getByRole('main').getByRole('status')
    await expect(reply).toHaveText(CONTACT_REPLY, { timeout: 1000 })
    await expect(reply).toBeFocused()
    await expect(reply).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.contact-form')).toHaveCount(0)
    await expect(page.getByRole('main')).not.toContainText(/em breve|sucesso|24h/)
    await expectNoExits()

    await page.getByRole('button', { name: 'Escrever outra mensagem' }).click()
    await expect(field(page, 'Nome Completo')).toBeFocused()
    await expect(field(page, 'Mensagem')).toHaveValue('')
  })
})

test.describe('newsletter do rodapé', () => {
  test('valida o e-mail como o formulário de contato', async ({ page }) => {
    const email = page.getByLabel('Seu e-mail')
    await subscribe(page)
    await expectFieldError(email, 'Email é obrigatório')
    await expect(email).toBeFocused()
    await expect(page.locator('#newsletter-error')).toBeInViewport({ ratio: 1 })

    // Passava na regra antiga, que só procurava o @
    await email.fill('ana@')
    await subscribe(page)
    await expectFieldError(email, 'Email inválido')
    await expect(page.getByText(NEWSLETTER_REPLY)).toHaveCount(0)
  })

  test('responde que nada foi enviado nem guardado, sem pedido nem espera', async ({ page }) => {
    const email = page.getByLabel('Seu e-mail')
    await email.fill('ana@exemplo.com')
    const expectNoExits = watchExits(page)
    await subscribe(page)

    const reply = page.getByRole('contentinfo').getByRole('status')
    await expect(reply).toHaveText(NEWSLETTER_REPLY, { timeout: 1000 })
    await expect(reply).toBeInViewport({ ratio: 1 })
    await expect(email).toHaveValue('')
    await expect(email).toHaveAttribute('aria-invalid', 'false')
    await expectNoExits()
  })
})

test.describe('botões que só avisam', () => {
  const buttons = [
    { area: 'main', name: '(00) 00000-0000', opens: 'o telefone' },
    { area: 'main', name: 'contato@exemplo.com', opens: 'o e-mail' },
    { area: 'main', name: 'WhatsApp', opens: 'o WhatsApp' },
    { area: 'main', name: 'Como Chegar', opens: 'o mapa' },
    { area: 'contentinfo', name: '(00) 00000-0000', opens: 'o telefone' },
    { area: 'contentinfo', name: 'contato@exemplo.com', opens: 'o e-mail' },
    { area: 'contentinfo', name: 'WhatsApp', opens: 'o WhatsApp' },
  ]

  for (const { area, name, opens } of buttons) {
    test(`${name} em ${area}`, async ({ page }) => {
      const expectNoExits = watchExits(page)
      await page.getByRole(area).getByRole('button', { name, exact: true }).click()
      await expect(page.locator('.notification')).toHaveText(
        new RegExp(`Demonstração: numa barbearia real, aqui abriria ${opens}\\.`),
      )
      await expectNoExits()
    })
  }

  test('GitHub e LinkedIn continuam sendo links', async ({ page }) => {
    for (const area of ['main', 'contentinfo']) {
      await expect(page.getByRole(area).getByRole('link', { name: 'GitHub' })).toBeVisible()
      await expect(page.getByRole(area).getByRole('link', { name: 'LinkedIn' })).toBeVisible()
    }
  })
})

test('o atendimento por telefone segue o funcionamento, e agendar é só pelo site', async ({
  page,
}) => {
  const main = page.getByRole('main')
  await expect(main.getByText('Segunda a sexta, 9h às 19h; sábado, 8h às 17h')).toBeVisible()
  await expect(
    page.getByRole('contentinfo').locator('small').filter({ hasText: 'Seg-Sex: 9h às 19h' }),
  ).toContainText('Sáb: 8h às 17h')
  await expect(
    main.locator('.faq-item').filter({ hasText: 'Como posso agendar' }).locator('p'),
  ).not.toHaveText(/telefone|whatsapp/i)
})

test('o build não tem link de WhatsApp, telefone nem e-mail', () => {
  const dist = resolve(import.meta.dirname, '../..', process.env.DIST_DIR ?? 'dist')
  const files = readdirSync(dist, { recursive: true }).filter((file) =>
    /\.(html|js|css)$/.test(file),
  )
  expect(files.length).toBeGreaterThan(5)

  const found = files.filter((file) =>
    /wa\.me|\btel:|mailto:/.test(readFileSync(join(dist, file), 'utf8')),
  )
  expect(found).toEqual([])
})
