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
  localDay,
  outcome,
  removeVisitors,
  tally,
} from './apoio.js'

let visitors = []
let deadlocksBefore

// Um deadlock vira SLOT_TAKEN e passaria por disputa normal: só o contador mostra
const deadlocks = () =>
  sql('select deadlocks from pg_stat_database where datname = current_database();')[0]

const cancel = ({ client }, id) => client.rpc('cancel_booking', { p_id: id })
const getSlots = ({ client }, id) => client.rpc('get_reschedule_slots', { p_id: id })
const reschedule = ({ client }, id, slot) =>
  client.rpc('reschedule', { p_id: id, p_starts_at: slot })

const instants = (slots) => slots.map((slot) => Date.parse(slot))

// Marca e devolve o id
async function booked(visitor, slot, options = {}) {
  const id = randomUUID()
  expect(outcome(await book(visitor, slot, { ...options, id }))).toBe('200')
  return id
}

// Onde cada agendamento destes visitantes está agora: { id: instante }
const positions = () =>
  Object.fromEntries(
    sql(`select id, extract(epoch from starts_at) * 1000 from public.bookings
      where visitor_id in (${idList(visitors)});`).map((row) => {
      const [id, start] = row.split('|')
      return [id, Number(start)]
    }),
  )

// Os últimos horários livres, longe das 2 horas em que nada mais muda
async function lastSlots(count, professional) {
  const slots = (await freeSlots(1, professional)).slice(-count)
  expect(slots).toHaveLength(count)
  return slots
}

// Os últimos horários livres de cada um dos dois últimos dias
async function lastTwoDays(count, professional) {
  const slots = await freeSlots(1, professional)
  const days = [...new Set(slots.map(localDay))].slice(-2)
  const lists = days.map((day) => slots.filter((slot) => localDay(slot) === day).slice(-count))
  expect(lists.map((list) => list.length)).toEqual([count, count])
  return lists
}

beforeAll(async () => {
  visitors = await createVisitors(10)
  deadlocksBefore = deadlocks()
})

afterEach(() => clearBookings(visitors))

afterAll(() => removeVisitors(visitors))

describe('cancelar e remarcar', () => {
  it('remarcar muda a agenda e libera o horário antigo; cancelar libera o novo', async () => {
    const [a, b] = visitors
    const [from, to] = await lastSlots(2, 1)
    const id = await booked(a, from)
    const isFree = async () => {
      const free = instants(await freeSlots(1, 1, b.client))
      return [from, to].map((slot) => free.includes(Date.parse(slot)))
    }
    const before = (await a.client.from('bookings').select('*')).data[0]

    const { status, data: options } = await getSlots(a, id)
    expect(status).toBe(200)
    expect(instants(options)).toEqual(expect.arrayContaining(instants([from, to])))
    expect(await isFree()).toEqual([false, true])

    const moved = await reschedule(a, id, to)
    expect(outcome(moved)).toBe('200')
    const { data: saved } = await a.client.from('bookings').select('*')
    expect(saved).toEqual([{ ...before, starts_at: to, ends_at: expect.any(String) }])
    // Mesmo formato de book: os campos da tabela que o site usa
    expect(moved.data).toEqual({
      id,
      service_id: 1,
      professional_id: 1,
      starts_at: to,
      ends_at: saved[0].ends_at,
      customer_name: 'Teste',
      created_at: before.created_at,
    })
    expect(await isFree()).toEqual([true, false])

    expect(outcome(await cancel(a, id))).toBe('204')
    expect((await a.client.from('bookings').select('id')).data).toEqual([])
    expect(await isFree()).toEqual([true, true])
  })

  it('B não cancela nem remarca o de A: a resposta é a de um agendamento que não existe', async () => {
    const [a, b] = visitors
    const [from, to] = await lastSlots(2, 1)
    const id = await booked(a, from)

    for (const call of [cancel, getSlots, reschedule]) {
      const others = await call(b, id, to)
      const missing = await call(b, randomUUID(), to)
      expect(outcome(others), call.name).toBe('400 NOT_FOUND')
      expect(others.error).toEqual(missing.error)
    }
    expect(positions()).toEqual({ [id]: Date.parse(from) })
  })

  it('horário que já passou: TOO_LATE nas três', async () => {
    const [a] = visitors
    const [from, to] = await lastSlots(2, 1)
    const id = await booked(a, from)
    // Cada execução usa um horário só seu em 2020
    sql(`update public.bookings set starts_at = t.at, ends_at = t.at + interval '1 second'
      from (select timestamptz '2020-01-01' + random() * interval '365 days' as at) t
      where id = '${id}';`)

    for (const call of [cancel, getSlots, reschedule]) {
      expect(outcome(await call(a, id, to)), call.name).toBe('400 TOO_LATE')
    }
    expect(Object.keys(positions())).toEqual([id])
  })

  it('sem sessão, as três são recusadas', async () => {
    const guest = { client: anon }
    const [slot] = await lastSlots(1, 1)
    for (const call of [cancel, getSlots, reschedule]) {
      const { status, error } = await call(guest, randomUUID(), slot)
      expect([status, error.code], call.name).toEqual([401, '42501'])
    }
  })
})

describe('disputa ao remarcar', () => {
  it('10 pessoas vão para o mesmo horário, 20 vezes: 1 consegue, e as outras ficam onde estavam', async () => {
    const slots = await lastSlots(11, 2)
    const target = slots.pop()

    for (let round = 1; round <= 20; round++) {
      const ids = await Promise.all(
        visitors.map((visitor, index) => booked(visitor, slots[index], { professional: 2 })),
      )
      const responses = await Promise.all(
        visitors.map((visitor, index) => reschedule(visitor, ids[index], target)),
      )
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 1, '400 SLOT_TAKEN': 9 })
      expect(positions(), `rodada ${round}`).toEqual(
        Object.fromEntries(
          ids.map((id, index) => [
            id,
            Date.parse(outcome(responses[index]) === '200' ? target : slots[index]),
          ]),
        ),
      )
      clearBookings(visitors)
    }
  })

  it('5 remarcam e 5 marcam no mesmo horário, 20 vezes: só 1 dos 10 consegue', async () => {
    const slots = await lastSlots(6, 2)
    const target = slots.pop()
    const movers = visitors.slice(0, 5)

    for (let round = 1; round <= 20; round++) {
      const ids = await Promise.all(
        movers.map((visitor, index) => booked(visitor, slots[index], { professional: 2 })),
      )
      const responses = await Promise.all(
        visitors.map((visitor, index) =>
          index < 5
            ? reschedule(visitor, ids[index], target)
            : book(visitor, target, { professional: 2 }),
        ),
      )
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 1, '400 SLOT_TAKEN': 9 })
      // Quem perdeu ao remarcar continua com o seu
      const saved = positions()
      ids.forEach((id, index) => {
        const won = outcome(responses[index]) === '200'
        expect(saved[id], `rodada ${round}`).toBe(Date.parse(won ? target : slots[index]))
      })
      clearBookings(visitors)
    }
  })
})

describe('dois dias em sentidos opostos', () => {
  // Com as travas dos dias fora de ordem, uma esperaria a outra, e o Postgres
  // derrubaria uma delas: viraria SLOT_TAKEN com o horário livre
  it('5 pessoas vão e 5 voltam, cada uma para um horário livre, 20 vezes: todas conseguem', async () => {
    const [early, late] = await lastTwoDays(10, 3)
    // Cada pessoa tem o seu lugar em cada dia; as ímpares começam no segundo
    const places = visitors.map((_, index) =>
      index % 2 ? [late[index], early[index]] : [early[index], late[index]],
    )
    const ids = await Promise.all(
      visitors.map((visitor, index) => booked(visitor, places[index][0], { professional: 3 })),
    )

    for (let round = 1; round <= 20; round++) {
      const responses = await Promise.all(
        visitors.map((visitor, index) => reschedule(visitor, ids[index], places[index][round % 2])),
      )
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 10 })
    }
  })

  it('duas pessoas querem o lugar uma da outra, 20 vezes: nenhuma consegue, e nada se perde', async () => {
    const [a, b] = visitors
    const [[early], [late]] = await lastTwoDays(1, 3)
    const ids = [
      await booked(a, early, { professional: 3 }),
      await booked(b, late, { professional: 3 }),
    ]

    for (let round = 1; round <= 20; round++) {
      const responses = await Promise.all([
        reschedule(a, ids[0], late),
        reschedule(b, ids[1], early),
      ])
      expect(tally(responses), `rodada ${round}`).toEqual({ '400 SLOT_TAKEN': 2 })
      expect(positions()).toEqual({ [ids[0]]: Date.parse(early), [ids[1]]: Date.parse(late) })
    }
  })
})

describe('mesma pessoa ao mesmo tempo', () => {
  it('remarcar e cancelar o mesmo, 20 vezes: sempre termina cancelado', async () => {
    const [a] = visitors
    const [from, to] = await lastSlots(2, 1)

    for (let round = 1; round <= 20; round++) {
      const id = await booked(a, from)
      // Alterna quem sai primeiro, para as duas ordens acontecerem
      const calls = [() => reschedule(a, id, to), () => cancel(a, id)]
      if (round % 2) calls.reverse()
      const responses = await Promise.all(calls.map((call) => call()))
      if (round % 2) responses.reverse()

      const [moved, cancelled] = responses
      expect(outcome(cancelled), `rodada ${round}`).toBe('204')
      if (moved.error) expect(outcome(moved), `rodada ${round}`).toBe('400 NOT_FOUND')
      else expect(moved.data, `rodada ${round}`).toMatchObject({ id, starts_at: to })
      expect(positions(), `rodada ${round}`).toEqual({})
    }
  })

  it('remarcar e marcar mais 3 ao mesmo tempo, 20 vezes: nunca passa de 2 horários', async () => {
    const [a] = visitors
    const [first, second, target, ...others] = await lastSlots(6, 2)
    const options = { professional: 2 }

    for (let round = 1; round <= 20; round++) {
      // Com 1 marcado cabe mais um; com 2, nenhum
      const existing = round % 2 ? [first] : [first, second]
      const [id] = await Promise.all(existing.map((slot) => booked(a, slot, options)))
      const [moved, ...added] = await Promise.all([
        reschedule(a, id, target),
        ...others.map((slot) => book(a, slot, options)),
      ])
      expect(outcome(moved), `rodada ${round}`).toBe('200')
      expect(tally(added), `rodada ${round}`).toEqual(
        round % 2 ? { 200: 1, '400 LIMIT_REACHED': 2 } : { '400 LIMIT_REACHED': 3 },
      )
      const saved = positions()
      expect(Object.keys(saved), `rodada ${round}`).toHaveLength(2)
      expect(saved[id]).toBe(Date.parse(target))
      clearBookings(visitors)
    }
  })

  it('remarcar para um horário e bloquear o mesmo, 20 vezes: só um dos dois vale', async () => {
    const [a] = visitors
    const [from, to] = await lastSlots(2, 3)
    const id = await booked(a, from, { professional: 3 })

    for (let round = 1; round <= 20; round++) {
      const calls = [
        () => reschedule(a, id, to),
        () => a.client.rpc('set_block', { p_professional: 3, p_starts_at: to, p_blocked: true }),
      ]
      if (round % 2) calls.reverse()
      const responses = await Promise.all(calls.map((call) => call()))
      if (round % 2) responses.reverse()

      const [moved, blocked] = responses.map(outcome)
      expect([moved, blocked], `rodada ${round}`).toEqual(
        moved === '200' ? ['200', '400 SLOT_TAKEN'] : ['400 INVALID_SLOT', '204'],
      )
      expect(positions()).toEqual({ [id]: Date.parse(moved === '200' ? to : from) })

      sql(`delete from public.visitor_blocks where visitor_id = '${a.id}';`)
      expect(outcome(await reschedule(a, id, from))).toBe('200')
    }
  })

  it('20 toques em remarcar dão a mesma resposta; 20 em cancelar, só um cancela', async () => {
    const [a] = visitors
    const [from, to] = await lastSlots(2, 1)
    const id = await booked(a, from)

    const moves = await Promise.all(Array.from({ length: 20 }, () => reschedule(a, id, to)))
    expect(tally(moves)).toEqual({ 200: 20 })
    for (const { data } of moves) expect(data).toEqual(moves[0].data)
    expect(positions()).toEqual({ [id]: Date.parse(to) })

    const cancels = await Promise.all(Array.from({ length: 20 }, () => cancel(a, id)))
    expect(tally(cancels)).toEqual({ 204: 1, '400 NOT_FOUND': 19 })
  })
})

describe('com as tarefas de hora em hora rodando junto', () => {
  it('remarcar sem parar durante a limpeza e os exemplos: ninguém falha nem perde o horário', async () => {
    const slots = await lastSlots(20, 1)
    const ids = await Promise.all(visitors.map((visitor, index) => booked(visitor, slots[index])))
    // Usuários antigos com horário recente: os que a limpeza trava e não pode apagar
    sql(`update auth.users set created_at = now() - interval '8 days'
      where id in (${idList(visitors)});`)

    let running = true
    const jobs = promisify(execFile)('docker', [
      ...['exec', 'supabase_db_maos-de-tesoura', 'psql', '-U', 'postgres'],
      ...['-v', 'ON_ERROR_STOP=1', '-qAt'],
      ...Array.from({ length: 100 }, () => [
        ...['-c', 'select private.seed_examples()', '-c', 'select private.cleanup()'],
      ]).flat(),
    ]).finally(() => (running = false))

    let round = 0
    while (running || round < 20) {
      round++
      // Cada pessoa vai e volta entre dois horários só dela
      const place = (index) => slots[index + (round % 2) * 10]
      const responses = await Promise.all(
        visitors.map((visitor, index) => reschedule(visitor, ids[index], place(index))),
      )
      expect(tally(responses), `rodada ${round}`).toEqual({ 200: 10 })
      expect(positions(), `rodada ${round}`).toEqual(
        Object.fromEntries(ids.map((id, index) => [id, Date.parse(place(index))])),
      )
    }
    // Um erro nas tarefas aparece aqui
    await jobs
    // As conexões atualizam o contador a cada segundo de uso: a esta altura ele já
    // tem tudo o que este arquivo fez
    expect(deadlocks()).toBe(deadlocksBefore)
  })
})
