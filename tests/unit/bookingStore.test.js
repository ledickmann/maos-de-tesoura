import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { professionals, services } from '@/data/catalog'
import { book, BookingError, getFreeSlots } from '@/services/bookingApi'
import { useBookingStore } from '@/stores/booking'

vi.mock('@/services/bookingApi', async (importOriginal) => ({
  ...(await importOriginal()),
  book: vi.fn(),
  getFreeSlots: vi.fn(),
}))

const [corte, barba, combo] = services
const [joao, pedro, carlos] = professionals

const monday9h = '2027-01-04T12:00:00+00:00'
const monday10h = '2027-01-04T13:00:00+00:00'
const tuesday9h = '2027-01-05T12:00:00+00:00'

let store

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-03T15:00:00Z') }) // domingo, meio-dia
  setActivePinia(createPinia())
  store = useBookingStore()
  book.mockReset().mockResolvedValue({})
  getFreeSlots.mockReset().mockResolvedValue([monday9h, monday10h, tuesday9h])
})

afterEach(() => {
  vi.useRealTimers()
})

const choose = async (service, professional) => {
  store.selectService(service)
  store.selectProfessional(professional)
  await vi.waitFor(() => expect(store.loadingSlots).toBe(false))
}

describe('escolhas', () => {
  it('marca o primeiro dia que tem horário livre', async () => {
    await choose(corte, joao)
    expect(store.day).toBe('2027-01-04')
    expect(store.daySlots).toEqual([monday9h, monday10h])
  })

  it('trocar de barbeiro limpa só a hora e mantém o dia que ainda tem vaga', async () => {
    await choose(corte, joao)
    store.selectDay('2027-01-05')
    store.startsAt = tuesday9h
    store.name = 'Ana'
    await choose(corte, carlos)
    expect(store).toMatchObject({ day: '2027-01-05', startsAt: null, name: 'Ana' })
  })

  it('vai para o primeiro dia com vaga se o escolhido lotou', async () => {
    await choose(corte, joao)
    store.selectDay('2027-01-05')
    getFreeSlots.mockResolvedValue([monday10h])
    await choose(corte, carlos)
    expect(store.day).toBe('2027-01-04')
  })

  it('fica sem dia quando nenhum tem vaga', async () => {
    getFreeSlots.mockResolvedValue([])
    await choose(corte, joao)
    expect(store.day).toBeNull()
  })

  it('tira o barbeiro que não faz o serviço novo e mantém o que faz', async () => {
    await choose(corte, pedro)
    store.selectService(combo)
    expect(store.professional).toEqual(pedro)
    store.selectService(barba)
    expect(store.professional).toBeNull()
  })

  it('tocar no mesmo barbeiro não apaga nada', async () => {
    await choose(corte, joao)
    store.startsAt = monday9h
    store.selectProfessional(joao)
    expect(store.startsAt).toBe(monday9h)
    expect(getFreeSlots).toHaveBeenCalledTimes(1)
  })

  it('resposta atrasada de uma escolha antiga não troca a nova', async () => {
    let answerJoao
    getFreeSlots.mockImplementation((_, professional) =>
      professional === joao.id
        ? new Promise((resolve) => (answerJoao = resolve))
        : Promise.resolve([tuesday9h]),
    )
    store.selectService(corte)
    store.selectProfessional(joao)
    await choose(corte, carlos)
    answerJoao([monday9h])
    await vi.advanceTimersByTimeAsync(0)
    expect(store.day).toBe('2027-01-05')
    expect(store.daySlots).toEqual([tuesday9h])
  })
})

describe('confirmar', () => {
  const open = vi.fn()
  const sentIds = () => book.mock.calls.map(([request]) => request.id)

  beforeEach(async () => {
    open.mockReset()
    await choose(corte, joao)
    store.startsAt = monday9h
    store.name = 'Ana'
  })

  it('abre a confirmação e limpa as escolhas', async () => {
    await store.confirm(open)
    expect(open).toHaveBeenCalledWith(sentIds()[0])
    expect(store).toMatchObject({ service: null, professional: null, startsAt: null, name: '' })
  })

  it('dois toques mandam um pedido', async () => {
    await Promise.all([store.confirm(open), store.confirm(open)])
    expect(book).toHaveBeenCalledTimes(1)
  })

  it('repetir mantém o id; mudar o nome ou uma escolha troca', async () => {
    book.mockRejectedValue(new BookingError('OFFLINE'))
    await store.confirm(open)
    await store.confirm(open)
    store.name = 'Bia'
    await store.confirm(open)
    store.startsAt = monday10h
    await store.confirm(open)
    const [first, repeated, otherName, otherTime] = sentIds()
    expect(repeated).toBe(first)
    expect(new Set([first, otherName, otherTime]).size).toBe(3)
    expect(store).toMatchObject({ startsAt: monday10h, name: 'Bia' })
  })

  it('ID_REUSED abre a confirmação daquele id', async () => {
    book.mockRejectedValue(new BookingError('ID_REUSED'))
    await store.confirm(open)
    expect(open).toHaveBeenCalledWith(sentIds()[0])
  })

  it.each(['SLOT_TAKEN', 'INVALID_SLOT'])(
    '%s limpa a hora, recarrega a lista e mantém o nome',
    async (code) => {
      book.mockRejectedValue(new BookingError(code))
      await store.confirm(open)
      expect(store.confirmError.code).toBe(code)
      expect(store).toMatchObject({ startsAt: null, name: 'Ana' })
      expect(getFreeSlots).toHaveBeenCalledTimes(2)
      expect(open).not.toHaveBeenCalled()
    },
  )

  it('se a tela de confirmação não abre, dá para repetir o mesmo pedido', async () => {
    open.mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
    await store.confirm(open)
    expect(store.confirmError.code).toBe('OFFLINE')
    await store.confirm(open)
    const [first, repeated] = sentIds()
    expect(repeated).toBe(first)
    expect(store.service).toBeNull()
  })
})
