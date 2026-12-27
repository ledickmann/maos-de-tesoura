import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const request = {
  id: '11111111-1111-4111-8111-111111111111',
  serviceId: 1,
  professionalId: 1,
  startsAt: '2027-01-04T12:00:00+00:00',
  name: 'Ana',
}

const row = {
  id: request.id,
  service_id: 1,
  professional_id: 1,
  starts_at: request.startsAt,
  customer_name: 'Ana',
}

const booking = { ...request }

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const dbError = (code) => json({ code: 'P0001', message: code, details: null, hint: null }, 400)

const session = () =>
  json({
    access_token: 'token',
    refresh_token: 'renova',
    token_type: 'bearer',
    expires_in: 3600,
    user: { id: 'visitante', is_anonymous: true },
  })

// Nunca responde: só termina se alguém cancelar o pedido
const hang = (_url, { signal }) =>
  new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))

// O supabase-js é o de verdade; só a rede é de mentira
let api
let calls
let answers

beforeEach(async () => {
  calls = []
  answers = { signup: session, logout: () => new Response(null, { status: 204 }) }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      const name = new URL(url).pathname.split('/').at(-1)
      init?.signal?.throwIfAborted() // como o fetch de verdade: nem sai do aparelho
      calls.push(name)
      return answers[name](url, init)
    }),
  )
  vi.resetModules()
  api = await import('@/services/bookingApi')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const codeOf = (promise) =>
  promise.then(
    () => 'sem erro',
    (error) => error.code,
  )

describe('tradução dos erros', () => {
  it.each(['SLOT_TAKEN', 'INVALID_SLOT', 'INVALID_NAME', 'LIMIT_REACHED', 'ID_REUSED'])(
    '%s chega com o código do banco',
    async (code) => {
      answers.book = () => dbError(code)
      expect(await codeOf(api.book(request))).toBe(code)
      expect(calls).toEqual(['signup', 'book'])
    },
  )

  it('429 no login vira RATE_LIMIT', async () => {
    answers.signup = () => json({ code: 'over_request_rate_limit', message: 'limite' }, 429)
    expect(await codeOf(api.book(request))).toBe('RATE_LIMIT')
    expect(calls).toEqual(['signup'])
  })

  it('429 no banco vira RATE_LIMIT', async () => {
    answers.get_free_slots = () => json({ message: 'limite' }, 429)
    expect(await codeOf(api.getFreeSlots(1, 1))).toBe('RATE_LIMIT')
  })

  it.each([500, 502, 503])('%i vira OFFLINE', async (status) => {
    answers.get_free_slots = () => json({ message: 'erro interno' }, status)
    expect(await codeOf(api.getFreeSlots(1, 1))).toBe('OFFLINE')
  })

  it('falha de rede vira OFFLINE, com o texto da tela', async () => {
    answers.get_free_slots = () => Promise.reject(new TypeError('Failed to fetch'))
    await expect(api.getFreeSlots(1, 1)).rejects.toMatchObject({
      code: 'OFFLINE',
      message:
        'A agenda está fora do ar agora. O resto do site continua funcionando. Tente de novo em alguns minutos.',
    })
  })

  it('8 segundos sem resposta viram OFFLINE e cancelam o pedido', async () => {
    let signal
    answers.get_free_slots = (url, init) => {
      signal = init.signal
      return hang(url, init)
    }
    vi.useFakeTimers()
    const code = codeOf(api.getFreeSlots(1, 1))
    await vi.waitUntil(() => signal)

    await vi.advanceTimersByTimeAsync(7000)
    expect(signal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(signal.aborted).toBe(true)
    expect(await code).toBe('OFFLINE')
  })
})

describe('horários livres', () => {
  it('não cria usuário', async () => {
    answers.get_free_slots = () => json([request.startsAt])
    expect(await api.getFreeSlots(1, 1)).toEqual([request.startsAt])
    expect(calls).toEqual(['get_free_slots'])
  })
})

describe('confirmar', () => {
  it('entra só na primeira vez', async () => {
    answers.book = () => json(row)
    expect(await api.book(request)).toEqual(booking)
    await api.book(request)
    expect(calls).toEqual(['signup', 'book', 'book'])
  })

  it.each([
    ['usuário apagado', () => dbError('NO_SESSION')],
    ['401', () => json({ code: 'PGRST303', message: 'JWT expired' }, 401)],
  ])('%s: entra de novo e repete uma vez', async (_, refuse) => {
    const replies = [refuse, () => json(row)]
    answers.book = () => replies.shift()()
    expect(await api.book(request)).toEqual(booking)
    expect(calls).toEqual(['signup', 'book', 'logout', 'signup', 'book'])
  })

  it('não insiste depois da segunda recusa', async () => {
    answers.book = () => dbError('NO_SESSION')
    expect(await codeOf(api.book(request))).toBe('NO_SESSION')
    expect(calls.filter((name) => name === 'book')).toHaveLength(2)
  })

  it('resposta perdida: acha o que foi gravado', async () => {
    answers.book = () => Promise.reject(new TypeError('Failed to fetch'))
    answers.bookings = () => json([row])
    expect(await api.book(request)).toEqual(booking)
    expect(calls).toEqual(['signup', 'book', 'bookings'])
  })

  it('login que só responde depois do limite não grava nada escondido', async () => {
    let finishSignup
    answers.signup = () => new Promise((resolve) => (finishSignup = () => resolve(session())))
    answers.bookings = () => json([])
    vi.useFakeTimers()
    const code = codeOf(api.book(request))
    await vi.waitUntil(() => finishSignup)
    await vi.advanceTimersByTimeAsync(8000)
    finishSignup()
    await vi.advanceTimersByTimeAsync(8000)
    expect(await code).toBe('OFFLINE')
    expect(calls).not.toContain('book')
  })

  it('resposta perdida e nada gravado: devolve o erro', async () => {
    answers.book = () => Promise.reject(new TypeError('Failed to fetch'))
    answers.bookings = () => json([])
    expect(await codeOf(api.book(request))).toBe('OFFLINE')
  })
})

describe('agenda do dia', () => {
  const own = {
    kind: 'own',
    id: request.id,
    starts_at: '2027-01-04T12:00:00+00:00',
    ends_at: '2027-01-04T12:30:00+00:00',
    service_id: 1,
    customer_name: 'Ana',
  }
  const reserved = {
    kind: 'reserved',
    starts_at: '2027-01-04T13:00:00+00:00',
    ends_at: '2027-01-04T13:30:00+00:00',
  }
  const day = {
    opens_at: '2027-01-04T12:00:00+00:00',
    closes_at: '2027-01-04T22:00:00+00:00',
    rows: [own, reserved],
  }

  it('entra na primeira vez e devolve as linhas prontas', async () => {
    let body
    answers.get_day_agenda = (_url, init) => {
      body = JSON.parse(init.body)
      return json(day)
    }
    expect(await api.getDayAgenda(1, '2027-01-04')).toEqual({
      opensAt: day.opens_at,
      closesAt: day.closes_at,
      rows: [
        {
          kind: 'own',
          id: own.id,
          startsAt: own.starts_at,
          endsAt: own.ends_at,
          serviceId: 1,
          name: 'Ana',
        },
        { kind: 'reserved', startsAt: reserved.starts_at, endsAt: reserved.ends_at },
      ],
    })
    expect(body).toEqual({ p_professional: 1, p_day: '2027-01-04' })
    await api.getDayAgenda(1, '2027-01-05')
    expect(calls).toEqual(['signup', 'get_day_agenda', 'get_day_agenda'])
  })

  it('duas trocas rápidas na primeira visita criam um usuário só', async () => {
    answers.get_day_agenda = () => json(day)
    await Promise.all([api.getDayAgenda(1, '2027-01-04'), api.getDayAgenda(2, '2027-01-04')])
    expect(calls).toEqual(['signup', 'get_day_agenda', 'get_day_agenda'])
  })

  it('usuário apagado: entra de novo e repete uma vez', async () => {
    const replies = [() => dbError('NO_SESSION'), () => json(day)]
    answers.get_day_agenda = () => replies.shift()()
    expect((await api.getDayAgenda(1, '2027-01-04')).rows).toHaveLength(2)
    expect(calls).toEqual(['signup', 'get_day_agenda', 'logout', 'signup', 'get_day_agenda'])
  })

  it('depois de um login que falhou, tentar de novo entra', async () => {
    answers.signup = () => json({ message: 'erro interno' }, 500)
    expect(await codeOf(api.getDayAgenda(1, '2027-01-04'))).toBe('OFFLINE')
    answers.signup = session
    answers.get_day_agenda = () => json(day)
    expect((await api.getDayAgenda(1, '2027-01-04')).rows).toHaveLength(2)
  })
})

describe('ler um agendamento', () => {
  it('sem sessão devolve null sem chamar nada', async () => {
    expect(await api.getBooking(request.id)).toBeNull()
    expect(calls).toEqual([])
  })

  it('id que não é uuid devolve null', async () => {
    answers.book = () => json(row)
    await api.book(request)
    answers.bookings = () => json({ code: '22P02', message: 'invalid input syntax' }, 400)
    expect(await api.getBooking('abc')).toBeNull()
  })
})
