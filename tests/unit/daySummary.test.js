import { describe, expect, it } from 'vitest'
import { summarizeDay } from '@/utils/daySummary'

const HAIRCUT = 1
const COMBO = 3

const day = (haircutMark = null) => [
  { kind: 'own', serviceId: HAIRCUT, mark: haircutMark },
  { kind: 'free' },
  { kind: 'example', serviceId: HAIRCUT, mark: null },
  { kind: 'example', serviceId: COMBO, mark: null },
  { kind: 'blocked' },
]

describe('resumo do dia', () => {
  it('2 cortes e 1 combo: 3 clientes, nenhuma falta, R$ 85', () => {
    expect(summarizeDay(day())).toEqual({ clients: 3, noShows: 0, expected: 85, reserved: 0 })
  })

  it('falta num corte: continuam 3 clientes, e o previsto cai para R$ 60', () => {
    expect(summarizeDay(day('no_show'))).toEqual({
      clients: 3,
      noShows: 1,
      expected: 60,
      reserved: 0,
    })
  })

  it('atendido não muda a conta', () => {
    expect(summarizeDay(day('attended'))).toEqual(summarizeDay(day()))
  })

  it('reservados por outros visitantes ficam fora da soma', () => {
    const rows = [...day(), { kind: 'reserved' }, { kind: 'reserved' }]
    expect(summarizeDay(rows)).toEqual({ clients: 3, noShows: 0, expected: 85, reserved: 2 })
  })

  it('dia sem ninguém', () => {
    expect(summarizeDay([{ kind: 'free' }])).toEqual({
      clients: 0,
      noShows: 0,
      expected: 0,
      reserved: 0,
    })
  })
})
