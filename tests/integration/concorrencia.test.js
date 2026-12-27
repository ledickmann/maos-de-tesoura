import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '../helpers/db.js'
import { LOCAL_KEY, LOCAL_URL } from '../helpers/local.js'

const TABLES = ['services', 'professionals', 'professional_services', 'bookings']

const newClient = () => createClient(LOCAL_URL, LOCAL_KEY, { auth: { persistSession: false } })

const anon = newClient()
let visitors = []

const visitorIds = () => visitors.map(({ id }) => `'${id}'`).join(',')

const book = (visitor, slot, { id = randomUUID(), service = 1, professional = 1 } = {}) =>
  visitor.client.rpc('book', {
    p_id: id,
    p_service: service,
    p_professional: professional,
    p_starts_at: slot,
    p_name: 'Teste',
  })

// "200" ou "400 SLOT_TAKEN": o status HTTP entra junto para um 5xx nunca passar
const outcome = ({ status, error }) => (error ? `${status} ${error.message}` : String(status))

const tally = (responses) =>
  responses.map(outcome).reduce((all, key) => ({ ...all, [key]: (all[key] ?? 0) + 1 }), {})

async function freeSlots(service, professional) {
  const { data, error } = await anon.rpc('get_free_slots', {
    p_service: service,
    p_professional: professional,
  })
  expect(error).toBeNull()
  return data
}

// 10:00 e 10:30 de São Paulo (UTC-3) do último dia em que os dois estão livres
async function lastMorning(service, professional) {
  const slots = await freeSlots(service, professional)
  const day = slots
    .filter((slot) => slot.includes('T13:00'))
    .map((slot) => slot.slice(0, 10))
    .findLast((date) => slots.some((slot) => slot.startsWith(`${date}T13:30`)))
  return [`${day}T13:00:00+00:00`, `${day}T13:30:00+00:00`]
}

const clearBookings = () =>
  sql(`delete from public.bookings where visitor_id in (${visitorIds()});`)

beforeAll(async () => {
  visitors = await Promise.all(
    Array.from({ length: 10 }, async () => {
      const client = newClient()
      const { data, error } = await client.auth.signInAnonymously()
      if (error) throw error
      return { client, id: data.user.id }
    }),
  )
})

afterEach(clearBookings)

// Só os visitantes daqui: outros testes podem estar usando o mesmo banco
afterAll(() => sql(`delete from auth.users where id in (${visitorIds()});`))

describe('disputa por horário', () => {
  it('10 visitantes no mesmo horário, 20 vezes: 1 consegue e 9 recebem SLOT_TAKEN', async () => {
    const [slot] = await lastMorning(1, 1)

    for (let round = 1; round <= 20; round++) {
      const responses = await Promise.all(visitors.map((visitor) => book(visitor, slot)))
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 1, '400 SLOT_TAKEN': 9 })
      clearBookings()
    }
  })

  it('horários que se cruzam (45 min às 10:00 e às 10:30), 20 vezes: só 1 consegue', async () => {
    const slots = await lastMorning(3, 2)

    for (let round = 1; round <= 20; round++) {
      const responses = await Promise.all(
        visitors.map((visitor, index) =>
          book(visitor, slots[index % 2], { service: 3, professional: 2 }),
        ),
      )
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 1, '400 SLOT_TAKEN': 9 })
      clearBookings()
    }
  })
})

describe('mesma pessoa ao mesmo tempo', () => {
  it('5 horários diferentes de uma vez: só 2 passam', async () => {
    const slots = (await freeSlots(1, 3)).slice(-5)

    for (let round = 1; round <= 5; round++) {
      const responses = await Promise.all(
        slots.map((slot) => book(visitors[0], slot, { professional: 3 })),
      )
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 2, '400 LIMIT_REACHED': 3 })
      clearBookings()
    }
  })

  it('dois toques em Confirmar: 1 agendamento e duas respostas iguais de sucesso', async () => {
    const [slot] = await lastMorning(1, 3)

    for (let round = 1; round <= 10; round++) {
      const id = randomUUID()
      const [first, second] = await Promise.all([
        book(visitors[0], slot, { id, professional: 3 }),
        book(visitors[0], slot, { id, professional: 3 }),
      ])
      expect([outcome(first), outcome(second)], `rodada ${round}`).toEqual(['200', '200'])
      expect(first.data).toEqual(second.data)
      expect(sql(`select id from public.bookings where visitor_id = '${visitors[0].id}';`)).toEqual(
        [id],
      )
      clearBookings()
    }
  })
})

describe('limpeza durante um agendamento', () => {
  it('visitante antigo que está agendando na hora da limpeza não perde o horário', async () => {
    const visitorId = randomUUID()
    const bookingId = randomUUID()
    const slot = (await freeSlots(1, 2)).at(-1)
    sql(`insert into auth.users (id, is_anonymous, created_at)
      values ('${visitorId}', true, now() - interval '8 days');`)

    try {
      // Segura a transação do agendamento aberta enquanto a limpeza começa
      const booking = promisify(execFile)('docker', [
        ...['exec', '-e', `PGAPPNAME=${visitorId}`, 'supabase_db_maos-de-tesoura'],
        ...['psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', 'begin'],
        ...[
          '-c',
          `select private.do_book('${visitorId}', '${bookingId}', 1, 2, '${slot}', 'Teste')`,
        ],
        ...['-c', 'select pg_sleep(2)', '-c', 'commit'],
      ])
      await expect
        .poll(
          () =>
            sql(`select wait_event from pg_stat_activity where application_name = '${visitorId}';`),
          { timeout: 5000 },
        )
        .toEqual(['PgSleep'])
      sql('select private.cleanup();')
      await booking

      expect(sql(`select id from public.bookings where id = '${bookingId}';`)).toEqual([bookingId])
    } finally {
      sql(`delete from auth.users where id = '${visitorId}';`)
    }
  })
})

describe('acesso direto pela API', () => {
  it('B não lê a linha de A', async () => {
    const [a, b] = visitors
    const [slot] = await lastMorning(1, 1)
    const id = randomUUID()
    expect(outcome(await book(a, slot, { id }))).toBe('200')

    const own = await a.client.from('bookings').select('id')
    expect(own.data).toEqual([{ id }])

    const all = await b.client.from('bookings').select('*')
    expect(all.data).toEqual([])
    const byId = await b.client.from('bookings').select('*').eq('id', id)
    expect(byId.data).toEqual([])
  })

  it.each(TABLES)('sem sessão não se lê %s', async (table) => {
    const { data, error, status } = await anon.from(table).select('*')
    expect({ data, code: error.code, status }).toEqual({ data: null, code: '42501', status: 401 })
  })

  it.each(TABLES)('gravar direto em %s é recusado, com e sem sessão', async (table) => {
    const [slot] = await lastMorning(1, 1)
    const id = randomUUID()
    expect(outcome(await book(visitors[0], slot, { id }))).toBe('200')

    // Em bookings, só as linhas daqui: outros testes podem estar agendando
    const scope = table === 'bookings' ? `where visitor_id in (${visitorIds()})` : ''
    const snapshot = () => sql(`select t from public.${table} t ${scope} order by t::text;`)
    const samples = {
      services: { id: 9, name: 'Intruso', duration_min: 30, price_cents: 1 },
      professionals: { id: 9, name: 'Intruso' },
      professional_services: { professional_id: 2, service_id: 2 },
      bookings: {
        id: randomUUID(),
        visitor_id: visitors[0].id,
        customer_name: 'Intruso',
        service_id: 1,
        professional_id: 2,
        starts_at: slot,
        ends_at: new Date(Date.parse(slot) + 30 * 60_000).toISOString(),
      },
    }
    const row = samples[table]
    // Alvo que existe: na tabela bookings, a linha do próprio visitante
    const [column, value] = {
      services: ['id', 1],
      professionals: ['id', 1],
      professional_services: ['professional_id', 1],
      bookings: ['id', id],
    }[table]
    const before = snapshot()

    for (const [client, status] of [
      [anon, 401],
      [visitors[0].client, 403],
    ]) {
      const responses = [
        await client.from(table).insert(row),
        await client.from(table).update(row).eq(column, value),
        await client.from(table).delete().eq(column, value),
      ]
      expect(responses.map((response) => [response.status, response.error?.code])).toEqual(
        Array(3).fill([status, '42501']),
      )
    }
    expect(snapshot()).toEqual(before)
  })

  it('sem sessão não agenda', async () => {
    const [slot] = await lastMorning(1, 1)
    const { error, status } = await book({ client: anon }, slot)
    expect([status, error.code]).toEqual([401, '42501'])
  })

  it('o schema private não é exposto', async () => {
    const { error } = await visitors[0].client.schema('private').rpc('cleanup')
    expect(error.code).toBe('PGRST106')
  })
})
