import { execFileSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addDays,
  bookableDays,
  formatDay,
  formatDayShort,
  localDay,
  localTime,
  weekday,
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
    import { bookableDays, formatDay, formatDayShort, localDay, localTime, weekday } from './src/utils/dates.js'
    const at = '2027-01-05T00:30:00Z'
    const day = localDay(at)
    console.log(JSON.stringify([
      new Date(at).getHours(), day, localTime(at), formatDay(day), formatDayShort(day), weekday(day),
      bookableDays().length,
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
    ])
  })
})
