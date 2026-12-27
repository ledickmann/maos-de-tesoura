/**
 * Único arquivo que fala com o Supabase. Quem chama recebe os dados prontos ou
 * um BookingError, com o código do problema e o texto para a tela.
 */

import { INVALID_NAME_MESSAGE } from '@/utils/validation'

const TIMEOUT_MS = 8000

const OFFLINE_MESSAGE =
  'A agenda está fora do ar agora. O resto do site continua funcionando. Tente de novo em alguns minutos.'

export const TOO_LATE_MESSAGE =
  'Faltam menos de 2 horas. Numa barbearia real, você ligaria para avisar.'

const messages = {
  SLOT_TAKEN: 'Alguém acabou de marcar esse horário. Escolha outro.',
  INVALID_SLOT: 'Esse horário não está mais disponível. Escolha outro.',
  INVALID_NAME: INVALID_NAME_MESSAGE,
  LIMIT_REACHED:
    'Esta demonstração permite 2 horários por pessoa. Eles são apagados em até 7 dias.',
  TOO_LATE: TOO_LATE_MESSAGE,
  NOT_FOUND: 'Esse cliente não está mais na agenda. Confira a lista atualizada.',
  BLOCK_LIMIT: 'Dá para bloquear até 40 horários. Libere um para bloquear outro.',
  RATE_LIMIT: 'Muita gente testando agora. Tente daqui a pouco',
  ID_REUSED: OFFLINE_MESSAGE,
  NO_SESSION: OFFLINE_MESSAGE,
  OFFLINE: OFFLINE_MESSAGE,
}

// Os textos acima falam com quem agenda; estes, com quem cuida da agenda
const blockMessages = {
  SLOT_TAKEN: 'Alguém acabou de marcar esse horário. Escolha outro para bloquear.',
  INVALID_SLOT: 'Esse horário já passou. Escolha um que ainda não começou.',
}

// E estes, com o cliente que vai mexer no próprio horário
const GONE_MESSAGE = 'Esse horário não está mais neste aparelho.'
const ownMessages = { NOT_FOUND: GONE_MESSAGE, NO_SESSION: GONE_MESSAGE }

export class BookingError extends Error {
  constructor(code, cause, message = messages[code]) {
    super(message, { cause })
    this.name = 'BookingError'
    this.code = code
  }
}

// As funções do banco mandam o código na mensagem do erro
const toBookingError = (error, status = error.status) => {
  if (error instanceof BookingError) return error
  if (Object.hasOwn(messages, error.message)) return new BookingError(error.message, error)
  if (status === 429) return new BookingError('RATE_LIMIT', error)
  if (status === 401) return new BookingError('NO_SESSION', error)
  return new BookingError('OFFLINE', error)
}

let clientPromise = null

// O cliente só é baixado quando alguma tela da agenda precisa dele
const getClient = () => {
  clientPromise ??= import('@supabase/supabase-js')
    .then(({ createClient }) =>
      createClient(
        import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        {
          // Sem renovação em segundo plano: a sessão é renovada quando for usada
          auth: { autoRefreshToken: false, detectSessionInUrl: false },
          // As chamadas de login não aceitam um signal: o limite delas é posto aqui
          global: {
            fetch: (input, init) =>
              fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) }),
          },
        },
      ),
    )
    .catch((error) => {
      clientPromise = null
      throw error
    })
  return clientPromise
}

// O limite vale para a operação inteira: baixar o cliente, entrar e chamar o banco.
// O signal cancela o pedido em andamento e impede que um próximo comece.
const runOperation = async (work) => {
  const controller = new AbortController()
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new BookingError('OFFLINE'))
    }, TIMEOUT_MS)
  })
  try {
    return await Promise.race([
      getClient().then((client) => work(client, controller.signal)),
      timeout,
    ])
  } catch (error) {
    throw toBookingError(error)
  } finally {
    clearTimeout(timer)
  }
}

const send = async (request) => {
  const { data, error, status } = await request
  if (error) throw toBookingError(error, status)
  return data
}

const hasSession = async (client) => {
  const { data, error } = await client.auth.getSession()
  if (data.session) return true
  // Só não há sessão se o servidor recusou a renovação. Se ele não respondeu, ela ainda pode valer.
  const refused = !error || (error.status >= 400 && error.status < 500 && error.status !== 429)
  if (!refused) throw toBookingError(error)
  return false
}

let signingIn = null

// Sem sessão, cria o usuário anônimo e devolve true. Dois pedidos ao mesmo tempo
// dividem o mesmo login.
const ensureSession = async (client) => {
  if (await hasSession(client)) return false
  signingIn ??= client.auth.signInAnonymously().finally(() => {
    signingIn = null
  })
  const { error } = await signingIn
  if (error) throw toBookingError(error)
  return true
}

// A limpeza de 7 dias apaga o usuário, mas a sessão continua no aparelho: larga
// essa sessão e repete uma única vez.
const withFreshSession = async (client, call) => {
  try {
    return await call()
  } catch (error) {
    if (error.code !== 'NO_SESSION') throw error
    await client.auth.signOut({ scope: 'local' })
    return call()
  }
}

const toBooking = (row) => ({
  id: row.id,
  serviceId: row.service_id,
  professionalId: row.professional_id,
  startsAt: row.starts_at,
  name: row.customer_name,
  createdAt: row.created_at,
})

// Inícios livres dos próximos 7 dias, em ordem. Não cria usuário.
export const getFreeSlots = (serviceId, professionalId) =>
  runOperation((client, signal) =>
    withFreshSession(client, () =>
      send(
        client
          .rpc('get_free_slots', { p_service: serviceId, p_professional: professionalId })
          .abortSignal(signal),
      ),
    ),
  )

// Os agendamentos deste aparelho. Sem sessão, nem pergunta ao banco.
const readOwn = (refine) =>
  runOperation(async (client, signal) => {
    if (!(await hasSession(client))) return []
    const { data, error, status } = await refine(
      client
        .from('bookings')
        .select('id, service_id, professional_id, starts_at, customer_name, created_at'),
    )
      .retry(false)
      .abortSignal(signal)
    // 22P02: o id do endereço não é um uuid. 401: a sessão não vale mais.
    if (error?.code === '22P02' || status === 401) return []
    if (error) throw toBookingError(error, status)
    return data.map(toBooking)
  })

// Um deles, ou null
export const getBooking = async (id) => {
  const [booking = null] = await readOwn((query) => query.eq('id', id))
  return booking
}

// Cancelamentos e remarcações ainda sem resposta
const changes = new Set()
const track = (change) => {
  changes.add(change)
  const forget = () => changes.delete(change)
  change.then(forget, forget)
  return change
}

// Todos, em ordem de data. Quem saiu de Meus horários no meio de uma mudança e já
// voltou espera por ela, para não ver o horário antigo.
export const getMyBookings = async () => {
  await Promise.allSettled(changes)
  return readOwn((query) => query.order('starts_at'))
}

const sendBooking = ({ id, serviceId, professionalId, startsAt, name }) =>
  runOperation((client, signal) =>
    withFreshSession(client, async () => {
      await ensureSession(client)
      const row = await send(
        client
          .rpc('book', {
            p_id: id,
            p_service: serviceId,
            p_professional: professionalId,
            p_starts_at: startsAt,
            p_name: name,
          })
          .abortSignal(signal),
      )
      return toBooking(row)
    }),
  )

// Repetir com o mesmo id não duplica
export const book = async (request) => {
  try {
    return await sendBooking(request)
  } catch (error) {
    if (error.code !== 'OFFLINE') throw error
    // Pode ter gravado e só a resposta ter se perdido
    const saved = await getBooking(request.id).catch(() => null)
    if (saved) return saved
    throw error
  }
}

// Um dia da agenda de um barbeiro. `opensAt` null: a casa não abre.
export const getDayAgenda = (professionalId, day) =>
  runOperation((client, signal) =>
    withFreshSession(client, async () => {
      await ensureSession(client)
      const agenda = await send(
        client
          .rpc('get_day_agenda', { p_professional: professionalId, p_day: day })
          .abortSignal(signal),
      )
      return {
        opensAt: agenda.opens_at,
        closesAt: agenda.closes_at,
        // `reserved`, de outro visitante, e `blocked` só trazem o início e o fim
        rows: agenda.rows.map((row) => ({
          kind: row.kind,
          id: row.id,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          serviceId: row.service_id,
          name: row.customer_name,
          phone: row.customer_phone,
          mark: row.mark,
        })),
      }
    }),
  )

// As duas mudam só o que este visitante vê, e repetir não muda nada. Devolvem true
// se foi preciso criar outro usuário: o que havia na tela era do anterior.
const change = (name, params) =>
  runOperation((client, signal) =>
    withFreshSession(client, async () => {
      const isNewVisitor = await ensureSession(client)
      await send(client.rpc(name, params).abortSignal(signal))
      return isNewVisitor
    }),
  )

// `status`: 'attended', 'no_show' ou null, que desfaz
export const setMark = (bookingId, status) =>
  change('set_mark', { p_booking: bookingId, p_status: status })

export const setBlock = async (professionalId, startsAt, blocked) => {
  try {
    return await change('set_block', {
      p_professional: professionalId,
      p_starts_at: startsAt,
      p_blocked: blocked,
    })
  } catch (error) {
    throw new BookingError(error.code, error, blockMessages[error.code])
  }
}

// Nunca cria usuário: sem sessão válida, o horário não existe mais neste aparelho
const callOwn = async (name, params) => {
  try {
    return await runOperation(async (client, signal) => {
      if (!(await hasSession(client))) throw new BookingError('NO_SESSION')
      return send(client.rpc(name, params).abortSignal(signal))
    })
  } catch (error) {
    throw new BookingError(error.code, error, ownMessages[error.code])
  }
}

// NOT_FOUND: o banco não acha mais o horário, então ele já estava cancelado
const cancelOnce = (id) =>
  callOwn('cancel_booking', { p_id: id }).catch((error) => {
    if (error.code !== 'NOT_FOUND') throw error
  })

export const cancelBooking = (id) =>
  track(
    cancelOnce(id).catch((error) => {
      if (error.code !== 'OFFLINE') throw error
      // Pode ter apagado e só a resposta ter se perdido. Repetir não tem risco.
      return cancelOnce(id)
    }),
  )

// Inícios livres para este agendamento, em ordem. O horário atual dele também vem.
export const getRescheduleSlots = (id) => callOwn('get_reschedule_slots', { p_id: id })

const saveReschedule = async (id, startsAt) => {
  try {
    return toBooking(await callOwn('reschedule', { p_id: id, p_starts_at: startsAt }))
  } catch (error) {
    // Pode ter gravado e só a resposta ter se perdido. TOO_LATE também é resposta
    // para quem repete depois de ter mudado para daqui a menos de 2 horas.
    if (!['OFFLINE', 'TOO_LATE'].includes(error.code)) throw error
    const saved = await getBooking(id).catch(() => null)
    if (saved && Date.parse(saved.startsAt) === Date.parse(startsAt)) return saved
    throw error
  }
}

export const rescheduleBooking = (id, startsAt) => track(saveReschedule(id, startsAt))
