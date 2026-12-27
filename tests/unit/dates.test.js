import { execFileSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addDays,
  bookableDays,
  currentWorkday,
  fillDay,
  formatDay,
  formatDayShort,
  formatMoment,
  groupByDay,
  localDay,
  localTime,
  weekday,
  weekdayName,
} from '@/utils/dates'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('21h30 em São Paulo, já amanhã em UTC', () => {
  beforeEach(() => {
    vi.setSystemTime('2027-01-05T00:30:00Z') // segunda, 4 de janeiro, 21h30
  })

  it('hoje ainda é segunda', () => {
    expect(localDay(new Date())).toBe('2027-01-04')
    expect(localTime(new Date())).toBe('21:30')
  })

  it('os dias vão de hoje até o sexto dia à frente', () => {
    expect(bookableDays()).toEqual([
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
    ])
  })
})

describe('sábado às 16h30', () => {
  beforeEach(() => {
    vi.setSystemTime('2027-01-09T19:30:00Z')
  })

  it('começa no sábado, e o dia seguinte é domingo', () => {
    const [today, tomorrow] = bookableDays()
    expect(weekday(today)).toBe(6)
    expect(weekday(tomorrow)).toBe(0)
    expect(localTime(new Date())).toBe('16:30')
    expect(formatDayShort(today)).toBe('Sáb 9/1')
    expect(formatDayShort(tomorrow)).toBe('Dom 10/1')
  })
})

it('dia da semana em minúsculas e sem "-feira"', () => {
  const days = Array.from({ length: 7 }, (_, index) => addDays('2027-01-03', index))
  expect(days.map(weekdayName)).toEqual([
    'domingo',
    'segunda',
    'terça',
    'quarta',
    'quinta',
    'sexta',
    'sábado',
  ])
})

describe('virada de ano', () => {
  it('23h30 do dia 31 ainda é o ano velho', () => {
    vi.setSystemTime('2027-01-01T02:30:00Z')
    const days = bookableDays()
    expect(days.slice(0, 2)).toEqual(['2026-12-31', '2027-01-01'])
    expect(formatDay(days[0])).toBe('Quinta, 31 de dezembro')
    expect(formatDay(days[1])).toBe('Sexta, 1 de janeiro')
  })

  it('meia-noite é 00:00 do dia novo', () => {
    expect(localDay('2027-01-01T03:00:00+00:00')).toBe('2027-01-01')
    expect(localTime('2027-01-01T03:00:00+00:00')).toBe('00:00')
  })
})

describe('dia em que a agenda abre', () => {
  it.each([
    ['segunda, meia-noite', '2027-01-04T03:00:00Z', '2027-01-04'],
    ['segunda, 18h59', '2027-01-04T21:59:00Z', '2027-01-04'],
    ['segunda, 19h em ponto, já fechada', '2027-01-04T22:00:00Z', '2027-01-05'],
    ['segunda, 21h, já terça em UTC', '2027-01-05T00:00:00Z', '2027-01-05'],
    ['sexta, 19h: sábado abre', '2027-01-08T22:00:00Z', '2027-01-09'],
    ['sábado, 16h59', '2027-01-09T19:59:00Z', '2027-01-09'],
    ['sábado, 17h30: pula o domingo', '2027-01-09T20:30:00Z', '2027-01-11'],
    ['domingo de manhã', '2027-01-10T13:00:00Z', '2027-01-11'],
    ['31 de dezembro, 21h: já é o ano novo', '2027-01-01T00:00:00Z', '2027-01-01'],
  ])('%s', (_, now, day) => {
    vi.setSystemTime(now)
    expect(currentWorkday()).toBe(day)
  })
})

describe('linhas do dia', () => {
  // O banco manda os instantes assim, em UTC: 12h lá são 9h na barbearia
  const at = (time) => `2027-01-04T${time}:00+00:00`
  const row = (kind, start, end) => ({ kind, startsAt: at(start), endsAt: at(end) })
  const summary = (agenda) =>
    fillDay(agenda).map(({ kind, startsAt }) => `${localTime(startsAt)} ${kind}`)

  it('dia vazio: um bloco livre a cada 30 minutos, da abertura ao fechamento', () => {
    const rows = summary({ opensAt: at('12:00'), closesAt: at('22:00'), rows: [] })
    expect(rows).toHaveLength(20)
    expect(rows[0]).toBe('09:00 free')
    expect(rows.at(-1)).toBe('18:30 free')
  })

  it('quem ocupa mais de um bloco fica em uma linha só', () => {
    const rows = [
      row('example', '12:00', '12:30'),
      row('own', '13:00', '14:00'),
      row('reserved', '14:00', '14:30'),
      row('example', '15:00', '16:00'),
    ]
    expect(summary({ opensAt: at('12:00'), closesAt: at('16:00'), rows })).toEqual([
      '09:00 example',
      '09:30 free',
      '10:00 own',
      '11:00 reserved',
      '11:30 free',
      '12:00 example',
    ])
  })

  it('leva inteiras as linhas que vieram do banco', () => {
    const own = { ...row('own', '12:00', '12:30'), id: 'a', serviceId: 1, name: 'Ana' }
    expect(fillDay({ opensAt: at('12:00'), closesAt: at('12:30'), rows: [own] })).toEqual([own])
  })
})

describe('formatação', () => {
  it('escreve o dia por extenso e curto', () => {
    expect(formatDay('2027-01-04')).toBe('Segunda, 4 de janeiro')
    expect(formatDay('2027-01-09')).toBe('Sábado, 9 de janeiro')
    expect(formatDay('2027-03-07')).toBe('Domingo, 7 de março')
    expect(formatDayShort('2027-01-04')).toBe('Seg 4/1')
  })

  it('lê o instante como o banco manda', () => {
    expect(localTime('2027-01-04T12:00:00+00:00')).toBe('09:00')
  })

  it('soma dias em fevereiro de ano bissexto', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01')
  })
})

// O fuso é lido quando o Node abre: só dá para trocar em outro processo
describe('fuso do aparelho', () => {
  const script = `
    import { bookableDays, currentWorkday, fillDay, formatDay, formatDayShort, localDay, localTime, weekday } from './src/utils/dates.js'
    const at = '2027-01-05T00:30:00Z'
    const day = localDay(at)
    const RealDate = Date
    globalThis.Date = class extends RealDate {
      constructor(...args) {
        super(...(args.length ? args : [at]))
      }
    }
    const rows = fillDay({ opensAt: '2027-01-05T12:00:00Z', closesAt: '2027-01-05T13:00:00Z', rows: [] })
    console.log(JSON.stringify([
      new Date(at).getHours(), day, localTime(at), formatDay(day), formatDayShort(day), weekday(day),
      bookableDays().length, currentWorkday(), rows.map(({ startsAt }) => localTime(startsAt)),
    ]))`

  it.each([
    ['Asia/Tokyo', 9],
    ['UTC', 0],
    ['America/Sao_Paulo', 21],
  ])('em %s o resultado é o mesmo', (TZ, deviceHour) => {
    const output = execFileSync('node', ['--input-type=module', '-e', script], {
      env: { ...process.env, TZ },
      encoding: 'utf8',
    })
    expect(JSON.parse(output)).toEqual([
      deviceHour,
      '2027-01-04',
      '21:30',
      'Segunda, 4 de janeiro',
      'Seg 4/1',
      1,
      7,
      '2027-01-05',
      ['09:00', '09:30'],
    ])
  })
})

describe('horários na tela', () => {
  it('o dia e a hora por extenso, com "às" preso à hora', () => {
    expect(formatMoment('2027-01-04T12:00:00+00:00')).toBe('Segunda, 4 de janeiro, às\u00a009:00')
  })

  it('separa os inícios livres nos 7 dias, pelo dia de São Paulo', () => {
    vi.setSystemTime('2027-01-04T12:00:00Z')
    const monday = '2027-01-05T00:30:00+00:00' // 21h30 de segunda
    const tuesday = '2027-01-05T12:00:00+00:00'
    const days = groupByDay([monday, tuesday])
    expect(days.map(({ value }) => value)).toEqual(bookableDays())
    expect(days.map(({ slots }) => slots)).toEqual([[monday], [tuesday], [], [], [], [], []])
  })
})
