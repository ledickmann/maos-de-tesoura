import { expect, test } from '@playwright/test'
import { sql } from '../helpers/db.js'
import { LOCAL_URL } from '../helpers/local.js'

const CDNS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdnjs.cloudflare.com',
  'cdn.materialdesignicons.com',
]

// Endereço do banco no page.route: tudo, só as funções (rpc) ou só o login
export const API = `${LOCAL_URL}/**`
export const rpc = (name) => `${LOCAL_URL}/rest/v1/rpc/${name}`

// Fontes e ícones não fazem parte dos testes, e esperar por eles atrasa cada página
export const blockCdn = (page) =>
  page.route(
    (url) => CDNS.includes(url.hostname),
    (route) => route.abort(),
  )

// Anota os visitantes que a página cria, para apagar só eles no fim
export const trackVisitors = (page) => {
  const ids = []
  page.on('response', async (response) => {
    if (!response.url().includes('/auth/v1/signup') || !response.ok()) return
    // A página pode fechar antes de o corpo ser lido; o banco ainda diz quem marcou
    const body = await response.json().catch(() => null)
    if (body) ids.push(body.user.id)
  })
  return ids
}

export const deleteVisitors = (ids) => {
  if (ids.length > 0) sql(`delete from auth.users where id in ('${ids.join("','")}');`)
}

// Cada projeto marca só com o seu barbeiro, e assim o celular e o desktop podem
// rodar ao mesmo tempo, em dois processos, sem disputar horário
const joao = { id: 1, name: 'João Silva' }
const carlos = { id: 3, name: 'Carlos Oliveira' }
const isDesktop = () => test.info().project.name === 'desktop'
export const ownBarber = () => (isDesktop() ? carlos : joao)
export const otherBarber = () => (isDesktop() ? joao : carlos)

export const step = (page, number) =>
  page.locator('.step').filter({ has: page.getByRole('heading', { name: `${number}. ` }) })

export const dayButtons = (page) => page.getByRole('group', { name: 'Dia' }).getByRole('button')

export const timeButtons = (page) =>
  page.getByRole('group', { name: 'Horários livres' }).getByRole('button')

export const chooseService = (page, name) =>
  step(page, 1)
    .getByRole('button', { name: new RegExp(`^${name.replace('+', '\\+')} \\d`) })
    .click()

export const chooseProfessional = async (page, name) => {
  await step(page, 2).getByRole('button', { name }).click()
  await expect(timeButtons(page).first()).toBeVisible()
}

// Marca o primeiro horário livre da tela e devolve a hora
export const chooseFirstTime = async (page) => {
  const button = timeButtons(page).first()
  const time = (await button.innerText()).trim()
  await button.click()
  return time
}

export const confirmButton = (page) => page.getByRole('button', { name: 'Confirmar agendamento' })
export const nameField = (page) => page.getByLabel('Seu nome')
export const success = (page) => page.getByRole('heading', { level: 1, name: 'Horário marcado' })

// Vai até a etapa 4 com o primeiro horário livre do barbeiro deste projeto
export const reachLastStep = async (page, name = 'Ana') => {
  await page.goto('booking?servico=1')
  await chooseProfessional(page, ownBarber().name)
  const time = await chooseFirstTime(page)
  await nameField(page).fill(name)
  return time
}
