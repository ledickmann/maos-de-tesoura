import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '../helpers/db.js'
import { LOCAL_KEY, LOCAL_URL } from '../helpers/local.js'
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

let visitors = []

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })
const localDay = (instant) => dayFormat.format(new Date(instant))

// Direto por HTTP: o que interessa é o texto que chega ao navegador
async function rawAgenda(visitor, professional, day) {
  const response = await fetch(`${LOCAL_URL}/rest/v1/rpc/get_day_agenda`, {
    method: 'POST',
    headers: {
      apikey: LOCAL_KEY,
      authorization: `Bearer ${visitor.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_professional: professional, p_day: day }),
  })
  const text = await response.text()
  expect(response.status, text).toBe(200)
  return text
}

const rowsAt = (text, instant) =>
  JSON.parse(text).rows.filter((row) => Date.parse(row.starts_at) === Date.parse(instant))

beforeAll(async () => {
  visitors = await createVisitors(10)
})

afterEach(() => clearBookings(visitors))

afterAll(() => removeVisitors(visitors))

describe('agenda do dia', () => {
  it('o segundo visitante vê o horário do primeiro só como reservado', async () => {
    const [a, b] = visitors
    const id = randomUUID()
    const name = 'Zuleica Quaresma'
    // Sobrancelha com João, num dia sem exemplo desse serviço: se o número dele
    // aparecer na resposta de B, só pode ter vindo do horário de A
    const eyebrow = /"service_id":\s*4\b/
    let slot
    for (const candidate of (await freeSlots(4, 1)).reverse()) {
      if (!eyebrow.test(await rawAgenda(b, 1, localDay(candidate)))) {
        slot = candidate
        break
      }
    }
    expect(slot, 'nenhum dia sem exemplo de sobrancelha').toBeDefined()

    const booked = await book(a, slot, { id, service: 4, name })
    expect(outcome(booked)).toBe('200')
    const { starts_at, ends_at } = booked.data
    const day = localDay(slot)

    expect(rowsAt(await rawAgenda(a, 1, day), slot)).toEqual([
      { kind: 'own', id, starts_at, ends_at, service_id: 4, customer_name: name },
    ])

    const text = await rawAgenda(b, 1, day)
    expect(rowsAt(text, slot)).toEqual([{ kind: 'reserved', starts_at, ends_at }])
    for (const secret of ['Zuleica', 'Quaresma', id, a.id]) expect(text).not.toContain(secret)
    expect(text).not.toMatch(eyebrow)
  })

  it('sem sessão a agenda é recusada', async () => {
    const { data, error, status } = await anon.rpc('get_day_agenda', {
      p_professional: 1,
      p_day: localDay(Date.now()),
    })
    expect({ data, code: error.code, status }).toEqual({ data: null, code: '42501', status: 401 })
  })
})

describe('geração de exemplos durante os agendamentos', () => {
  it('4 gerações em paralelo com 20 gravações por rodada: todas passam', async () => {
    // 20 horários que não se cruzam, em vários dias e nos três barbeiros. Ninguém
    // disputa com ninguém: um SLOT_TAKEN aqui seria um deadlock disfarçado por book.
    // Os das próximas 2 horas ficam fora, para nenhum vencer no meio do teste.
    const slots = (
      await Promise.all(
        [1, 2, 3].map(async (professional) =>
          (await freeSlots(1, professional))
            .filter((slot) => Date.parse(slot) > Date.now() + 2 * 3_600_000)
            .map((slot) => ({ slot, professional })),
        ),
      )
    ).flat()
    const step = Math.floor(slots.length / 20)
    const chosen = Array.from({ length: 20 }, (_, index) => slots[index * step])

    // Cada -c é uma transação; um erro em qualquer uma derruba o psql e o teste
    const seed = () =>
      promisify(execFile)('docker', [
        ...['exec', 'supabase_db_maos-de-tesoura', 'psql', '-U', 'postgres', '-qAt'],
        ...['-v', 'ON_ERROR_STOP=1'],
        ...Array(60).fill(['-c', 'select private.seed_examples()']).flat(),
      ])
    let seeding = true
    const seeds = Promise.all([seed(), seed(), seed(), seed()]).finally(() => (seeding = false))

    let rounds = 0
    do {
      const responses = await Promise.all(
        chosen.map(({ slot, professional }, index) =>
          book(visitors[index % 10], slot, { professional }),
        ),
      )
      expect(tally(responses), `rodada ${++rounds}`).toEqual({ 200: 20 })
      expect(
        sql(`select count(*) from public.bookings where visitor_id in (${idList(visitors)});`),
      ).toEqual(['20'])
      clearBookings(visitors)
    } while (seeding)
    await seeds

    expect(rounds).toBeGreaterThan(3)
  })
})
