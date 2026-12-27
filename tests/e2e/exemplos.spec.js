import { expect, test } from '@playwright/test'
import { blockCdn } from './apoio.js'

const STATS = ['16+', '3000+', '96%', '3']

const header = (page) => page.getByRole('banner')

// Encosta o alto do bloco no header fixo, como quem acabou de chegar nele
const bringBelowHeader = (page, block) =>
  block.evaluate((element) => {
    const headerBottom = document.querySelector('header').getBoundingClientRect().bottom
    const top = element.getBoundingClientRect().top + window.scrollY - headerBottom
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' })
  })

// Inteiro na tela e fora de baixo do header
const expectInView = async (page, locator) => {
  await expect(locator).toBeVisible()
  const headerBox = await header(page).boundingBox()
  const box = await locator.boundingBox()
  expect(box.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height)
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height)
}

test.beforeEach(async ({ page, isMobile }) => {
  await blockCdn(page)
  // A altura que sobra num celular com as barras do navegador
  if (isMobile) await page.setViewportSize({ width: 390, height: 664 })
})

test.describe('números de exemplo', () => {
  test('são os mesmos na Home e na Sobre', async ({ page }) => {
    const numbers = async (selector) =>
      (await page.locator(`${selector} .stat-number`).allInnerTexts()).sort()

    await page.goto('')
    await expect(page.locator('.stats-overlay .stat-number')).toHaveCount(4)
    expect(await numbers('.stats-overlay')).toEqual([...STATS].sort())

    await page.goto('about')
    await expect(page.locator('.story-stats .stat-number')).toHaveCount(4)
    expect(await numbers('.story-stats')).toEqual([...STATS].sort())
    expect(await numbers('.hero-section')).toEqual(['16+', '3', '3000+'])
  })

  for (const [path, selector] of [
    ['', '.stats-overlay'],
    ['about', '.hero-section'],
    ['about', '.story-stats'],
  ]) {
    test(`/${path} ${selector}: a etiqueta aparece junto com os números`, async ({ page }) => {
      await page.goto(path)
      const block = page.locator(selector)
      await bringBelowHeader(page, block)
      await expectInView(page, block.getByText('Números de exemplo', { exact: true }))
      await expectInView(page, block.locator('.stat-number').first())
    })
  }
})

test('depoimentos dizem que são de exemplo', async ({ page }) => {
  await page.goto('')
  const section = page.locator('section', {
    has: page.getByRole('heading', { name: 'O que Nossos Clientes Dizem' }),
  })
  await bringBelowHeader(page, section)
  await expectInView(page, section.getByText('Exemplo', { exact: true }))
  await expectInView(
    page,
    section.getByText('Depoimentos de exemplo, para mostrar como ficaria', { exact: true }),
  )
  await expect(section.locator('.testimonial-card').first()).toBeInViewport()
  await expect(section).not.toContainText(/reais/i)
})

test('WhatsApp só avisa: não abre outra aba nem faz requisição', async ({ page, context }) => {
  await page.goto('')
  const button = page.locator('main').getByRole('button', { name: 'WhatsApp' })
  await button.scrollIntoViewIfNeeded()
  await page.waitForLoadState('networkidle')
  await expect(page.locator('main a[href*="wa.me"]')).toHaveCount(0)

  const requests = []
  context.on('request', (request) => requests.push(request.url()))
  await button.click()
  await expect(page.locator('.notification')).toContainText(
    'Demonstração: numa barbearia real, aqui abriria o WhatsApp.',
  )
  await expect(page).toHaveURL(/\/maos-de-tesoura\/$/)
  expect(context.pages()).toHaveLength(1)
  expect(requests).toEqual([])
})

test.describe('menu do celular', () => {
  test.skip(({ isMobile }) => !isMobile, 'no desktop, os itens ficam sempre à vista')

  const openMenu = async (page) => {
    await header(page).getByRole('button', { name: 'Abrir menu' }).tap()
    await expect(page.locator('#menu-mobile')).toBeVisible()
  }

  test('tocar fora fecha, sem acionar o que está embaixo', async ({ page }) => {
    await page.goto('')
    // Deixa um botão de agendar na parte da tela que o menu não cobre
    const link = page.locator('main a[href$="servico=1"]')
    await link.evaluate((element) => {
      window.scrollBy({ top: element.getBoundingClientRect().bottom - 640, behavior: 'instant' })
    })
    const box = await link.boundingBox()
    const point = [box.x + box.width / 2, box.y + box.height / 2]
    const menu = page.locator('#menu-mobile')

    // Três vezes: abrir e fechar de novo continua funcionando
    for (let round = 0; round < 3; round += 1) {
      await openMenu(page)
      const menuBox = await menu.boundingBox()
      expect(menuBox.y + menuBox.height).toBeLessThan(point[1])
      await page.touchscreen.tap(...point)
      await expect(menu).toBeHidden()
      await expect(page).toHaveURL(/\/maos-de-tesoura\/$/)
    }

    // Com o menu fechado, o mesmo toque chega ao botão
    await page.touchscreen.tap(...point)
    await expect(page).toHaveURL(/\/booking\?servico=1$/)
  })

  test('Esc fecha e devolve o foco ao botão', async ({ page }) => {
    await page.goto('')
    await openMenu(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('#menu-mobile')).toBeHidden()
    await expect(header(page).getByRole('button', { name: 'Abrir menu' })).toBeFocused()
  })

  test('o próprio botão abre e fecha', async ({ page }) => {
    await page.goto('')
    await openMenu(page)
    await header(page).getByRole('button', { name: 'Fechar menu' }).tap()
    await expect(page.locator('#menu-mobile')).toBeHidden()
  })

  test('escolher um item fecha e abre a página', async ({ page }) => {
    await page.goto('')
    await openMenu(page)
    await page.locator('#menu-mobile').getByRole('link', { name: 'Sobre' }).tap()
    await expect(page).toHaveURL(/\/about$/)
    await expect(page.locator('#menu-mobile')).toBeHidden()
  })

  test('tocar no espaço vazio do cabeçalho também fecha', async ({ page }) => {
    await page.goto('')
    await openMenu(page)
    await page.touchscreen.tap(195, 35)
    await expect(page.locator('#menu-mobile')).toBeHidden()
  })

  test('com o celular deitado, o último botão do menu é alcançável', async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 })
    await page.goto('')
    await openMenu(page)
    const button = page.locator('#menu-mobile').getByRole('link', { name: 'Agendar Horário' })
    await button.scrollIntoViewIfNeeded()
    await expect(button).toBeInViewport({ ratio: 1 })
    await button.tap()
    await expect(page).toHaveURL(/\/booking$/)
  })

  test('alargar a tela com o menu aberto não trava a página', async ({ page }) => {
    await page.goto('')
    await openMenu(page)
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.locator('main a[href$="/booking"]').first().click()
    await expect(page).toHaveURL(/\/booking$/)
  })
})
