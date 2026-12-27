import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { expect } from 'vitest'
import { sql } from '../helpers/db.js'
import { LOCAL_KEY, LOCAL_URL } from '../helpers/local.js'

export const newClient = () =>
  createClient(LOCAL_URL, LOCAL_KEY, { auth: { persistSession: false } })

export const anon = newClient()

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })
export const localDay = (instant) => dayFormat.format(new Date(instant))

export const createVisitors = (count) =>
  Promise.all(
    Array.from({ length: count }, async () => {
      const client = newClient()
      const { data, error } = await client.auth.signInAnonymously()
      if (error) throw error
      return { client, id: data.user.id, token: data.session.access_token }
    }),
  )

// Só os visitantes passados: outros testes podem estar usando o mesmo banco
export const idList = (visitors) => visitors.map(({ id }) => `'${id}'`).join(',')
export const clearBookings = (visitors) =>
  sql(`delete from public.bookings where visitor_id in (${idList(visitors)});`)
export const removeVisitors = (visitors) =>
  sql(`delete from auth.users where id in (${idList(visitors)});`)

export const book = (
  visitor,
  slot,
  { id = randomUUID(), service = 1, professional = 1, name = 'Teste' } = {},
) =>
  visitor.client.rpc('book', {
    p_id: id,
    p_service: service,
    p_professional: professional,
    p_starts_at: slot,
    p_name: name,
  })

// "200" ou "400 SLOT_TAKEN": o status HTTP entra junto para um 5xx nunca passar
export const outcome = ({ status, error }) =>
  error ? `${status} ${error.message}` : String(status)

export const tally = (responses) =>
  responses.map(outcome).reduce((all, key) => ({ ...all, [key]: (all[key] ?? 0) + 1 }), {})

// Sem dizer quem pergunta, são os horários de quem não tem sessão
export async function freeSlots(service, professional, client = anon) {
  const { data, error } = await client.rpc('get_free_slots', {
    p_service: service,
    p_professional: professional,
  })
  expect(error).toBeNull()
  return data
}
