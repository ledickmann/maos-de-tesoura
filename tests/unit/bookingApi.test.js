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

  // Quem está pedindo, pelo que foi no cabeçalho
  const answerAs = () => {
    const callers = []
    answers.get_free_slots = (_url, init) => {
      callers.push(new Headers(init.headers).get('authorization'))
      return json([])
    }
    return callers
  }
  const signIn = async () => {
    answers.book = () => json(row)
    await api.book(request)
    calls.length = 0
  }
  const visitor = 'Bearer token'

  it('usa a sessão do aparelho, para descontar os próprios bloqueios', async () => {
    await signIn()
    const callers = answerAs()
    await api.getFreeSlots(1, 1)
    expect(callers).toEqual([visitor])
    expect(calls).toEqual(['get_free_slots'])
  })

  it('sessão vencida que o servidor não renova: segue sem ela e sem usuário novo', async () => {
    await signIn()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 60 * 60 * 1000 })
    answers.token = () => json({ code: 'refresh_token_not_found', message: 'vencida' }, 400)
    const callers = answerAs()
    expect(await api.getFreeSlots(1, 1)).toEqual([])
    expect(callers).toHaveLength(1)
    expect(callers).not.toContain(visitor)
    expect(calls).toEqual(['token', 'get_free_slots'])
  })

  it('sessão recusada com 401: repete sem ela e sem usuário novo', async () => {
    await signIn()
    const replies = [() => json({ code: 'PGRST303', message: 'JWT expired' }, 401), () => json([])]
    answers.get_free_slots = () => replies.shift()()
    expect(await api.getFreeSlots(1, 1)).toEqual([])
    expect(calls).toEqual(['get_free_slots', 'logout', 'get_free_slots'])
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
    mark: 'no_show',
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
          mark: 'no_show',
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

describe('controle do dia', () => {
  const bodyOf = (name) => {
    const bodies = []
    answers[name] = (_url, init) => {
      bodies.push(JSON.parse(init.body))
      return new Response(null, { status: 204 })
    }
    return bodies
  }
  const mark = () => api.setMark(request.id, 'attended')
  const block = () => api.setBlock(3, request.startsAt, true)

  it('marca e desfaz', async () => {
    const bodies = bodyOf('set_mark')
    await api.setMark(request.id, 'no_show')
    await api.setMark(request.id, null)
    expect(bodies).toEqual([
      { p_booking: request.id, p_status: 'no_show' },
      { p_booking: request.id, p_status: null },
    ])
    expect(calls).toEqual(['signup', 'set_mark', 'set_mark'])
  })

  it('bloqueia e libera', async () => {
    const bodies = bodyOf('set_block')
    await block()
    await api.setBlock(3, request.startsAt, false)
    expect(bodies).toEqual([
      { p_professional: 3, p_starts_at: request.startsAt, p_blocked: true },
      { p_professional: 3, p_starts_at: request.startsAt, p_blocked: false },
    ])
  })

  it.each([
    ['set_mark', 'NOT_FOUND', 'Esse cliente não está mais na agenda. Confira a lista atualizada.'],
    [
      'set_block',
      'BLOCK_LIMIT',
      'Dá para bloquear até 40 horários. Libere um para bloquear outro.',
    ],
    [
      'set_block',
      'SLOT_TAKEN',
      'Alguém acabou de marcar esse horário. Escolha outro para bloquear.',
    ],
    ['set_block', 'INVALID_SLOT', 'Esse horário já passou. Escolha um que ainda não começou.'],
  ])('%s: %s tem texto próprio', async (name, code, message) => {
    answers[name] = () => dbError(code)
    const action = name === 'set_mark' ? mark : block
    await expect(action()).rejects.toMatchObject({ code, message })
  })

  it.each([
    ['set_mark', () => mark()],
    ['set_block', () => block()],
  ])('%s: sem rede vira OFFLINE; usuário apagado entra de novo', async (name, action) => {
    answers[name] = () => Promise.reject(new TypeError('Failed to fetch'))
    await expect(action()).rejects.toMatchObject({
      code: 'OFFLINE',
      message: expect.stringContaining('A agenda está fora do ar agora.'),
    })
    calls.length = 0
    const replies = [() => dbError('NO_SESSION'), () => new Response(null, { status: 204 })]
    answers[name] = () => replies.shift()()
    await action()
    expect(calls).toEqual([name, 'logout', 'signup', name])
  })

  it('8 segundos sem resposta viram OFFLINE', async () => {
    answers.set_mark = hang
    vi.useFakeTimers()
    const code = codeOf(mark())
    await vi.waitUntil(() => calls.includes('set_mark'))
    await vi.advanceTimersByTimeAsync(8000)
    expect(await code).toBe('OFFLINE')
  })
})

describe('meus horários', () => {
  const other = '2027-01-05T13:00:00+00:00'
  const OFFLINE = expect.stringContaining('A agenda está fora do ar agora.')
  const GONE = 'Esse horário não está mais neste aparelho.'
  const lost = () => Promise.reject(new TypeError('Failed to fetch'))
  const done = () => new Response(null, { status: 204 })
  const expired = () => json({ code: 'PGRST303', message: 'JWT expired' }, 401)

  const signIn = async () => {
    answers.book = () => json(row)
    await api.book(request)
    calls.length = 0
  }
  // Uma resposta para cada chamada, na ordem
  const reply = (name, ...replies) => {
    answers[name] = (url, init) => replies.shift()(url, init)
  }
  const actions = [
    ['cancel_booking', () => api.cancelBooking(request.id)],
    ['get_reschedule_slots', () => api.getRescheduleSlots(request.id)],
    ['reschedule', () => api.rescheduleBooking(request.id, other)],
  ]

  it('lista em ordem de data', async () => {
    await signIn()
    let url
    answers.bookings = (address) => {
      url = new URL(address)
      return json([{ ...row, created_at: '2027-01-01T12:00:00+00:00' }])
    }
    expect(await api.getMyBookings()).toEqual([
      { ...booking, createdAt: '2027-01-01T12:00:00+00:00' },
    ])
    expect(url.searchParams.get('order')).toBe('starts_at.asc')
    expect(calls).toEqual(['bookings'])
  })

  it('sem sessão, a lista é vazia e nada é chamado', async () => {
    expect(await api.getMyBookings()).toEqual([])
    expect(calls).toEqual([])
  })

  it.each(actions)('%s sem sessão: o horário não existe mais aqui', async (_, action) => {
    await expect(action()).rejects.toMatchObject({ code: 'NO_SESSION', message: GONE })
    expect(calls).toEqual([])
  })

  it('sessão vencida que o servidor não renova: lista vazia, sem usuário novo', async () => {
    await signIn()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 60 * 60 * 1000 })
    answers.token = () => json({ code: 'refresh_token_not_found', message: 'vencida' }, 400)
    expect(await api.getMyBookings()).toEqual([])
    expect(calls).toEqual(['token'])
  })

  it('sessão vencida e servidor cheio: não diz que está vazia', async () => {
    await signIn()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 60 * 60 * 1000 })
    answers.token = () => json({ message: 'limite' }, 429)
    expect(await codeOf(api.getMyBookings())).toBe('RATE_LIMIT')
  })

  it('sessão recusada com 401: lista vazia, sem usuário novo', async () => {
    await signIn()
    answers.bookings = expired
    expect(await api.getMyBookings()).toEqual([])
    expect(calls).toEqual(['bookings'])
  })

  it.each(actions)('%s com 401 não cria usuário nem diz que deu certo', async (name, action) => {
    await signIn()
    answers[name] = expired
    await expect(action()).rejects.toMatchObject({ code: 'NO_SESSION', message: GONE })
    expect(calls).toEqual([name])
  })

  it.each(actions)('%s: faltando menos de 2 horas', async (name, action) => {
    await signIn()
    answers[name] = () => dbError('TOO_LATE')
    answers.bookings = () => json([row])
    await expect(action()).rejects.toMatchObject({
      code: 'TOO_LATE',
      message: 'Faltam menos de 2 horas. Numa barbearia real, você ligaria para avisar.',
    })
  })

  it('servidor fora: a lista avisa', async () => {
    await signIn()
    answers.bookings = lost
    await expect(api.getMyBookings()).rejects.toMatchObject({ code: 'OFFLINE', message: OFFLINE })
  })

  it('cancela', async () => {
    await signIn()
    let body
    answers.cancel_booking = (_url, init) => {
      body = JSON.parse(init.body)
      return done()
    }
    await api.cancelBooking(request.id)
    expect(body).toEqual({ p_id: request.id })
    expect(calls).toEqual(['cancel_booking'])
  })

  it('cancelar o que já não existe é sucesso', async () => {
    await signIn()
    answers.cancel_booking = () => dbError('NOT_FOUND')
    await api.cancelBooking(request.id)
    expect(calls).toEqual(['cancel_booking'])
  })

  it('cancelar com a resposta perdida: repete, e NOT_FOUND é sucesso', async () => {
    await signIn()
    reply('cancel_booking', lost, () => dbError('NOT_FOUND'))
    await api.cancelBooking(request.id)
    expect(calls).toEqual(['cancel_booking', 'cancel_booking'])
  })

  it('cancelar sem resposta nenhuma: 8 segundos em cada vez, e não afirma nada', async () => {
    await signIn()
    answers.cancel_booking = hang
    vi.useFakeTimers()
    const code = codeOf(api.cancelBooking(request.id))
    await vi.waitUntil(() => calls.length === 1)
    await vi.advanceTimersByTimeAsync(8000)
    await vi.waitUntil(() => calls.length === 2)
    await vi.advanceTimersByTimeAsync(8000)
    expect(await code).toBe('OFFLINE')
  })

  it('horários para remarcar', async () => {
    await signIn()
    answers.get_reschedule_slots = () => json([request.startsAt, other])
    expect(await api.getRescheduleSlots(request.id)).toEqual([request.startsAt, other])
    expect(calls).toEqual(['get_reschedule_slots'])
  })

  it.each(actions.slice(1))('%s: horário que sumiu fala com o cliente', async (name, action) => {
    await signIn()
    answers[name] = () => dbError('NOT_FOUND')
    await expect(action()).rejects.toMatchObject({ code: 'NOT_FOUND', message: GONE })
    expect(calls).toEqual([name])
  })

  it('remarca', async () => {
    await signIn()
    let body
    answers.reschedule = (_url, init) => {
      body = JSON.parse(init.body)
      return json({ ...row, starts_at: other })
    }
    expect(await api.rescheduleBooking(request.id, other)).toEqual({ ...booking, startsAt: other })
    expect(body).toEqual({ p_id: request.id, p_starts_at: other })
    expect(calls).toEqual(['reschedule'])
  })

  it.each([
    ['SLOT_TAKEN', 'Alguém acabou de marcar esse horário. Escolha outro.'],
    ['INVALID_SLOT', 'Esse horário não está mais disponível. Escolha outro.'],
  ])('remarcar: %s tem o texto de quem agenda', async (code, message) => {
    await signIn()
    answers.reschedule = () => dbError(code)
    await expect(api.rescheduleBooking(request.id, other)).rejects.toMatchObject({ code, message })
    expect(calls).toEqual(['reschedule'])
  })

  // TOO_LATE: a tentativa anterior mudou para daqui a menos de 2 horas
  it.each([
    ['resposta perdida', lost],
    ['TOO_LATE ao repetir', () => dbError('TOO_LATE')],
  ])('remarcar, %s: acha o que foi gravado', async (_, answer) => {
    await signIn()
    answers.reschedule = answer
    // O mesmo instante, escrito de outro jeito
    const saved = '2027-01-05T10:00:00-03:00'
    answers.bookings = () => json([{ ...row, starts_at: saved }])
    expect((await api.rescheduleBooking(request.id, other)).startsAt).toBe(saved)
    expect(calls).toEqual(['reschedule', 'bookings'])
  })

  it.each([
    ['nada gravado', () => json([row])],
    ['sem resposta também na conferência', lost],
  ])('remarcar, resposta perdida e %s: devolve o erro', async (_, answer) => {
    await signIn()
    answers.reschedule = lost
    answers.bookings = answer
    expect(await codeOf(api.rescheduleBooking(request.id, other))).toBe('OFFLINE')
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
