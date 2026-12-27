import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '../helpers/db.js'
import {
  anon,
  book,
  clearBookings,
  createVisitors,
  freeSlots,
  idList,
  localDay,
  outcome,
  removeVisitors,
  tally,
} from './apoio.js'

let visitors = []

const setMark = ({ client }, booking, status) =>
  client.rpc('set_mark', { p_booking: booking, p_status: status })

const setBlock = ({ client }, slot, { professional = 1, blocked = true } = {}) =>
  client.rpc('set_block', { p_professional: professional, p_starts_at: slot, p_blocked: blocked })

const clearControl = () =>
  sql(`delete from public.visitor_marks where visitor_id in (${idList(visitors)});
    delete from public.visitor_blocks where visitor_id in (${idList(visitors)});`)

const instants = (slots) => slots.map((slot) => Date.parse(slot))
const lastSlot = async (professional) => (await freeSlots(1, professional)).at(-1)

async function agendaRows({ client }, professional, day) {
  const { data, error } = await client.rpc('get_day_agenda', {
    p_professional: professional,
    p_day: day,
  })
  expect(error).toBeNull()
  return data.rows
}

const rowsAt = async (visitor, professional, slot) =>
  (await agendaRows(visitor, professional, localDay(slot))).filter(
    (row) => Date.parse(row.starts_at) === Date.parse(slot),
  )

// Um exemplo do último dia com horário livre
async function lastExample(visitor) {
  const day = localDay(await lastSlot(1))
  const example = (await agendaRows(visitor, 1, day)).findLast(({ kind }) => kind === 'example')
  expect(example, 'nenhum exemplo no último dia').toBeDefined()
  return example
}

beforeAll(async () => {
  visitors = await createVisitors(10)
})

afterEach(() => {
  clearBookings(visitors)
  clearControl()
})

afterAll(() => removeVisitors(visitors))

describe('marcas', () => {
  it('marcar, trocar e desfazer aparecem na leitura seguinte, e só para quem marcou', async () => {
    const [a, b] = visitors
    const id = randomUUID()
    const slot = await lastSlot(1)
    expect(outcome(await book(a, slot, { id }))).toBe('200')
    const example = await lastExample(a)

    const marks = async (visitor) => [
      (await rowsAt(visitor, 1, slot))[0].mark,
      (await rowsAt(visitor, 1, example.starts_at))[0].mark,
    ]
    expect(await marks(a)).toEqual([null, null])

    expect(outcome(await setMark(a, id, 'attended'))).toBe('204')
    expect(outcome(await setMark(a, example.id, 'no_show'))).toBe('204')
    expect(await marks(a)).toEqual(['attended', 'no_show'])
    // Para B, o horário de A é "reservado", que nem tem marca
    expect(await marks(b)).toEqual([undefined, null])

    expect(outcome(await setMark(a, id, 'no_show'))).toBe('204')
    expect(outcome(await setMark(a, example.id, null))).toBe('204')
    expect(await marks(a)).toEqual(['no_show', null])
  })

  it('B não marca nem desfaz o de A: a resposta é a de um agendamento que não existe', async () => {
    const [a, b] = visitors
    const id = randomUUID()
    expect(outcome(await book(a, await lastSlot(1), { id }))).toBe('200')
    expect(outcome(await setMark(a, id, 'attended'))).toBe('204')

    for (const status of ['no_show', null]) {
      const others = await setMark(b, id, status)
      const missing = await setMark(b, randomUUID(), status)
      expect(outcome(others)).toBe('400 NOT_FOUND')
      expect(others.error).toEqual(missing.error)
    }
    expect((await a.client.from('visitor_marks').select('booking_id, status')).data).toEqual([
      { booking_id: id, status: 'attended' },
    ])
  })

  it('status inválido é recusado sem erro de servidor', async () => {
    const [a] = visitors
    const { id } = await lastExample(a)
    const { status, error } = await setMark(a, id, 'cancelled')
    expect([status, error.code]).toEqual([400, '23514'])
    expect((await a.client.from('visitor_marks').select('*')).data).toEqual([])
  })
})

describe('bloqueios', () => {
  it('o horário bloqueado some para A, continua livre para B e volta quando A libera', async () => {
    const [a, b] = visitors
    const slot = await lastSlot(1)
    const start = Date.parse(slot)
    const isFree = async (client) => instants(await freeSlots(1, 1, client)).includes(start)

    expect(outcome(await setBlock(a, slot))).toBe('204')
    expect(await rowsAt(a, 1, slot)).toEqual([
      { kind: 'blocked', starts_at: slot, ends_at: expect.any(String) },
    ])
    expect(await rowsAt(b, 1, slot)).toEqual([])
    expect([await isFree(a.client), await isFree(b.client), await isFree(anon)]).toEqual([
      false,
      true,
      true,
    ])
    expect(outcome(await book(a, slot))).toBe('400 INVALID_SLOT')

    // B liberar o mesmo horário não mexe no de A
    expect(outcome(await setBlock(b, slot, { blocked: false }))).toBe('204')
    expect(await isFree(a.client)).toBe(false)

    expect(outcome(await setBlock(a, slot, { blocked: false }))).toBe('204')
    expect(await rowsAt(a, 1, slot)).toEqual([])
    expect(await isFree(a.client)).toBe(true)
  })

  it('50 bloqueios de uma vez da mesma pessoa: 40 passam', async () => {
    const [a] = visitors
    // Os das próximas 2 horas ficam fora, para nenhum vencer no meio do teste
    const slots = (
      await Promise.all(
        [1, 2, 3].map(async (professional) =>
          (await freeSlots(1, professional))
            .filter((slot) => Date.parse(slot) > Date.now() + 2 * 3_600_000)
            .slice(-17)
            .map((slot) => ({ slot, professional })),
        ),
      )
    )
      .flat()
      .slice(0, 50)
    expect(slots).toHaveLength(50)

    for (let round = 1; round <= 5; round++) {
      const responses = await Promise.all(
        slots.map(({ slot, professional }) => setBlock(a, slot, { professional })),
      )
      expect(tally(responses), `rodada ${round}`).toEqual({ 204: 40, '400 BLOCK_LIMIT': 10 })
      expect((await a.client.from('visitor_blocks').select('id')).data).toHaveLength(40)
      clearControl()
    }
  })
})

describe('bloqueio e agendamento ao mesmo tempo', () => {
  it('9 pessoas bloqueiam o horário que B agenda, 20 vezes: B sempre consegue', async () => {
    const slot = await lastSlot(2)
    const [b, ...blockers] = visitors

    for (let round = 1; round <= 20; round++) {
      const id = randomUUID()
      const [booked, ...blocks] = await Promise.all([
        book(b, slot, { id, professional: 2 }),
        ...blockers.map((visitor) => setBlock(visitor, slot, { professional: 2 })),
      ])
      expect(outcome(booked), `rodada ${round}`).toBe('200')

      // Quem chegou antes de B bloqueou; quem chegou depois encontrou ocupado
      const saved = sql(`select visitor_id from public.visitor_blocks
        where visitor_id in (${idList(visitors)});`)
      blocks.forEach((response, index) => {
        const expected = saved.includes(blockers[index].id) ? '204' : '400 SLOT_TAKEN'
        expect(outcome(response), `rodada ${round}`).toBe(expected)
      })

      // Nos dois casos, a agenda mostra uma linha só
      const [own, ...others] = await Promise.all(
        visitors.map((visitor) => rowsAt(visitor, 2, slot)),
      )
      expect(own).toMatchObject([{ kind: 'own', id }])
      for (const rows of others) expect(rows).toMatchObject([{ kind: 'reserved' }])

      clearBookings(visitors)
      clearControl()
    }
  })

  it('a mesma pessoa bloqueia e agenda o mesmo horário, 20 vezes: só um dos dois vale', async () => {
    const [a] = visitors
    const slot = await lastSlot(3)

    for (let round = 1; round <= 20; round++) {
      const [booked, blocked] = await Promise.all([
        book(a, slot, { professional: 3 }),
        setBlock(a, slot, { professional: 3 }),
      ])
      const won = outcome(booked) === '200' ? 'own' : 'blocked'
      expect([outcome(booked), outcome(blocked)], `rodada ${round}`).toEqual(
        won === 'own' ? ['200', '400 SLOT_TAKEN'] : ['400 INVALID_SLOT', '204'],
      )
      expect(await rowsAt(a, 3, slot)).toMatchObject([{ kind: won }])

      clearBookings(visitors)
      clearControl()
    }
  })
})

describe('acesso às marcas e aos bloqueios', () => {
  it('B não lê os de A, e ninguém grava direto nas tabelas', async () => {
    const [a, b] = visitors
    const { id } = await lastExample(a)
    const slot = await lastSlot(1)
    expect(outcome(await setMark(a, id, 'attended'))).toBe('204')
    expect(outcome(await setBlock(a, slot))).toBe('204')

    const rows = {
      visitor_marks: { visitor_id: b.id, booking_id: id, status: 'no_show' },
      visitor_blocks: {
        visitor_id: b.id,
        professional_id: 2,
        starts_at: slot,
        ends_at: new Date(Date.parse(slot) + 30 * 60_000).toISOString(),
      },
    }
    for (const [table, row] of Object.entries(rows)) {
      const before = (await a.client.from(table).select('*')).data
      expect(before, table).toHaveLength(1)
      expect((await b.client.from(table).select('*').eq('visitor_id', a.id)).data).toEqual([])
      expect((await anon.from(table).select('*')).status).toBe(401)

      for (const [client, status] of [
        [anon, 401],
        [a.client, 403],
        [b.client, 403],
      ]) {
        const responses = [
          await client.from(table).insert(row),
          await client.from(table).update(row).eq('visitor_id', a.id),
          await client.from(table).delete().eq('visitor_id', a.id),
        ]
        expect(responses.map((response) => [response.status, response.error?.code])).toEqual(
          Array(3).fill([status, '42501']),
        )
      }
      expect((await a.client.from(table).select('*')).data).toEqual(before)
      expect((await b.client.from(table).select('*')).data).toEqual([])
    }
  })

  it('sem sessão não se marca nem se bloqueia', async () => {
    const guest = { client: anon }
    for (const { status, error } of [
      await setMark(guest, randomUUID(), 'attended'),
      await setBlock(guest, await lastSlot(1)),
    ]) {
      expect([status, error.code]).toEqual([401, '42501'])
    }
  })

  it('usuário já apagado, com a sessão ainda válida no aparelho: NO_SESSION', async () => {
    const [removed] = await createVisitors(1)
    const { id } = await lastExample(removed)
    removeVisitors([removed])

    expect(outcome(await setMark(removed, id, 'attended'))).toBe('400 NO_SESSION')
    expect(outcome(await setBlock(removed, await lastSlot(1)))).toBe('400 NO_SESSION')
  })
})
