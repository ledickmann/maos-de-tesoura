import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { googleCalendarUrl, icsFile } from '@/utils/calendar'
import { getService, services } from '@/data/catalog'
import { readIcs } from '../helpers/ics.js'

const ID = 'b3b1c9de-6d3c-4b52-9a0e-5b1f0f6f2a11'

// Segunda, 4 de janeiro de 2027, às 10:00 em São Paulo, como o banco manda
const booking = (changes) => ({
  id: ID,
  serviceId: 1,
  professionalId: 1,
  startsAt: '2027-01-04T13:00:00+00:00',
  name: 'Zulmira',
  createdAt: '2027-01-02T13:00:00+00:00',
  ...changes,
})

const readLink = (url) => Object.fromEntries(new URL(url).searchParams)

const toDate = (stamp) =>
  new Date(stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime('2027-01-02T15:04:05.678Z')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('arquivo .ics', () => {
  it('traz tudo o que um calendário precisa', () => {
    expect(readIcs(icsFile(booking()))).toEqual({
      VERSION: '2.0',
      PRODID: '-//Mãos de Tesoura//Demonstração//PT-BR',
      UID: `${ID}@maos-de-tesoura`,
      DTSTAMP: '20270102T150405Z',
      DTSTART: '20270104T130000Z',
      DTEND: '20270104T133000Z',
      SUMMARY: 'Demonstração: Corte Masculino, Mãos de Tesoura',
      LOCATION: 'Barbearia de demonstração, sem atendimento de verdade',
      DESCRIPTION:
        'Este horário é uma demonstração: não há atendimento de verdade.\nBarbeiro: João Silva',
    })
  })

  it('tem um evento só, bem fechado e sem alarme', () => {
    const file = icsFile(booking())
    expect(file).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/)
    expect(file).toMatch(/\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/)
    expect(file.match(/BEGIN:/g)).toHaveLength(2)
    expect(file).not.toContain('VALARM')
  })

  it('só quebra linha com CRLF, e nenhuma passa de 75 octetos', () => {
    for (const { id: serviceId } of services) {
      for (const professionalId of [1, 2, 3]) {
        const file = icsFile(booking({ serviceId, professionalId }))
        expect(file.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
        for (const line of file.split('\r\n')) {
          expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
        }
      }
    }
  })

  it('escapa vírgula, ponto e vírgula, barra e quebra de linha', () => {
    vi.spyOn(getService(1), 'name', 'get').mockReturnValue('a,b;c\\d\ne')
    const file = icsFile(booking())
    expect(file).toContain('SUMMARY:Demonstração: a\\,b\\;c\\\\d\\ne\\, Mãos de Tesoura\r\n')
    expect(readIcs(file).SUMMARY).toBe('Demonstração: a,b;c\\d\ne, Mãos de Tesoura')
  })

  // Um a um, a dobra cai em cada posição possível do texto
  it('a dobra não parte letra com acento nem emoji', () => {
    const name = vi.spyOn(getService(1), 'name', 'get')
    for (let size = 0; size < 80; size++) {
      const text = `${'x'.repeat(size)}${'ãé💈'.repeat(20)}`
      name.mockReturnValue(text)
      const file = icsFile(booking())
      for (const line of file.split('\r\n')) {
        expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
        // Um emoji partido ao meio viraria outro caractere ao ser gravado
        expect(Buffer.from(line).toString()).toBe(line)
      }
      expect(readIcs(file).SUMMARY).toBe(`Demonstração: ${text}, Mãos de Tesoura`)
    }
  })

  it('remarcar muda o horário e mantém o UID; outro agendamento tem outro', () => {
    const before = readIcs(icsFile(booking()))
    vi.setSystemTime('2027-01-02T16:00:00Z')
    const after = readIcs(icsFile(booking({ startsAt: '2027-01-05T17:30:00+00:00' })))
    expect(after.UID).toBe(before.UID)
    expect(after.DTSTART).toBe('20270105T173000Z')
    expect(after.DTSTAMP > before.DTSTAMP).toBe(true)
    expect(readIcs(icsFile(booking({ id: 'outro' }))).UID).not.toBe(before.UID)
  })
})

describe('link do Google Agenda', () => {
  it('abre um evento novo com os mesmos dados do arquivo', () => {
    const url = googleCalendarUrl(booking({ serviceId: 3 }))
    const file = readIcs(icsFile(booking({ serviceId: 3 })))
    expect(url).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&/)
    expect(readLink(url)).toEqual({
      action: 'TEMPLATE',
      text: 'Demonstração: Corte + Barba, Mãos de Tesoura',
      dates: '20270104T130000Z/20270104T134500Z',
      ctz: 'America/Sao_Paulo',
      details: file.DESCRIPTION,
      location: file.LOCATION,
    })
    expect(file.SUMMARY).toBe(readLink(url).text)
    expect(`${file.DTSTART}/${file.DTEND}`).toBe(readLink(url).dates)
  })
})

describe('os dois', () => {
  it.each(services)('$name dura $duration minutos, e não os blocos da agenda', (service) => {
    const { DTSTART, DTEND } = readIcs(icsFile(booking({ serviceId: service.id })))
    expect(toDate(DTEND) - toDate(DTSTART)).toBe(service.duration * 60_000)
  })

  it('na virada do ano, o fim cai no ano novo', () => {
    // 20h45 do dia 31 em São Paulo
    const late = booking({ serviceId: 3, startsAt: '2026-12-31T23:45:00+00:00' })
    const { DTSTART, DTEND } = readIcs(icsFile(late))
    expect([DTSTART, DTEND]).toEqual(['20261231T234500Z', '20270101T003000Z'])
    expect(readLink(googleCalendarUrl(late)).dates).toBe('20261231T234500Z/20270101T003000Z')
  })

  it.each(['Asia/Tokyo', 'America/Los_Angeles', 'UTC'])('não mudam com o aparelho em %s', (tz) => {
    const here = [icsFile(booking()), googleCalendarUrl(booking())]
    vi.stubEnv('TZ', tz)
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(tz)
    expect([icsFile(booking()), googleCalendarUrl(booking())]).toEqual(here)
  })

  it('o instante vale em qualquer forma em que venha escrito', () => {
    expect(icsFile(booking({ startsAt: '2027-01-04T10:00:00-03:00' }))).toBe(icsFile(booking()))
  })

  it('não levam o nome da pessoa', () => {
    expect(icsFile(booking()).replaceAll('\r\n ', '')).not.toContain('Zulmira')
    expect(decodeURIComponent(googleCalendarUrl(booking()))).not.toContain('Zulmira')
  })
})
