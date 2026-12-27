import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '../helpers/db.js'
import {
  anon,
  book,
  clearBookings,
  createVisitors,
  freeSlots,
  idList,
  outcome,
  removeVisitors,
  tally,
} from './apoio.js'

const TABLES = ['services', 'professionals', 'professional_services', 'bookings']

let visitors = []

// Os exemplos ocupam parte de cada dia: em vez de hora fixa, o último horário livre
const lastSlot = async (service, professional) => (await freeSlots(service, professional)).at(-1)

// Os dois últimos inícios livres separados por 30 minutos
async function lastPair(service, professional) {
  const slots = await freeSlots(service, professional)
  const first = slots.findLastIndex(
    (slot, index) => Date.parse(slots[index + 1]) - Date.parse(slot) === 30 * 60_000,
  )
  expect(first, 'nenhum par de horários seguidos livre').toBeGreaterThanOrEqual(0)
  return slots.slice(first, first + 2)
}

beforeAll(async () => {
  visitors = await createVisitors(10)
})

afterEach(() => clearBookings(visitors))

afterAll(() => removeVisitors(visitors))

describe('disputa por horário', () => {
  it('10 visitantes no mesmo horário, 20 vezes: 1 consegue e 9 recebem SLOT_TAKEN', async () => {
    const slot = await lastSlot(1, 1)

    for (let round = 1; round <= 20; round++) {
      const responses = await Promise.all(visitors.map((visitor) => book(visitor, slot)))
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 1, '400 SLOT_TAKEN': 9 })
      clearBookings(visitors)
    }
  })

  it('horários que se cruzam (45 min, com início a 30 min um do outro), 20 vezes: só 1 consegue', async () => {
    const slots = await lastPair(3, 2)

    for (let round = 1; round <= 20; round++) {
      const responses = await Promise.all(
        visitors.map((visitor, index) =>
          book(visitor, slots[index % 2], { service: 3, professional: 2 }),
        ),
      )
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 1, '400 SLOT_TAKEN': 9 })
      clearBookings(visitors)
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
      clearBookings(visitors)
    }
  })

  it('dois toques em Confirmar: 1 agendamento e duas respostas iguais de sucesso', async () => {
    const slot = await lastSlot(1, 3)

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
      clearBookings(visitors)
    }
  })
})

describe('limpeza durante um agendamento', () => {
  it('visitante antigo que está agendando na hora da limpeza não perde o horário', async () => {
    const visitorId = randomUUID()
    const bookingId = randomUUID()
    const slot = await lastSlot(1, 2)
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
    const slot = await lastSlot(1, 1)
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
    const slot = await lastSlot(1, 1)
    const id = randomUUID()
    expect(outcome(await book(visitors[0], slot, { id }))).toBe('200')

    // Em bookings, só as linhas daqui: outros testes podem estar agendando
    const scope = table === 'bookings' ? `where visitor_id in (${idList(visitors)})` : ''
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
    const slot = await lastSlot(1, 1)
    const { error, status } = await book({ client: anon }, slot)
    expect([status, error.code]).toEqual([401, '42501'])
  })

  it('o schema private não é exposto', async () => {
    const { error } = await visitors[0].client.schema('private').rpc('cleanup')
    expect(error.code).toBe('PGRST106')
  })
})
