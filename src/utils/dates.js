/**
 * Dias e horas sempre no fuso da barbearia, qualquer que seja o do aparelho.
 * Um dia é o texto 'AAAA-MM-DD'; um instante é um Date ou o texto ISO do banco.
 */

const TIME_ZONE = 'America/Sao_Paulo'
const SLOT_MS = 30 * 60 * 1000

// Hora em que a casa fecha, do domingo (0: não abre) ao sábado
const CLOSING_HOURS = [0, 19, 19, 19, 19, 19, 17]

const instantFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const localParts = (instant) =>
  Object.fromEntries(
    instantFormatter.formatToParts(new Date(instant)).map(({ type, value }) => [type, value]),
  )

// Um dia não tem fuso: as contas com ele são feitas em UTC, onde todo dia tem 24 horas
const dayToDate = (day) => new Date(`${day}T00:00:00Z`)
const dayFormatter = (options) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...options })

const longFormatter = dayFormatter({ weekday: 'long', day: 'numeric', month: 'long' })
const shortFormatter = dayFormatter({ weekday: 'short' })
const weekdayFormatter = dayFormatter({ weekday: 'long' })

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

export const localDay = (instant) => {
  const { year, month, day } = localParts(instant)
  return `${year}-${month}-${day}`
}

export const localTime = (instant) => {
  const { hour, minute } = localParts(instant)
  return `${hour}:${minute}`
}

export const addDays = (day, amount) => {
  const date = dayToDate(day)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

// Os dias em que dá para agendar: de hoje até o 6º dia à frente
export const bookableDays = () => {
  const today = localDay(new Date())
  return Array.from({ length: 7 }, (_, index) => addDays(today, index))
}

// Os inícios livres separados nos 7 dias, inclusive os dias sem nenhum
export const groupByDay = (slots) =>
  bookableDays().map((value) => ({
    value,
    slots: slots.filter((slot) => localDay(slot) === value),
  }))

// 0 é domingo
export const weekday = (day) => dayToDate(day).getUTCDay()

// Hoje ou, com a casa já fechada, o próximo dia aberto
export const currentWorkday = () => {
  const { hour } = localParts(new Date())
  return bookableDays().find(
    (day, index) => CLOSING_HOURS[weekday(day)] > (index === 0 ? Number(hour) : 0),
  )
}

// O dia em ordem: os horários ocupados e, no resto, um bloco livre a cada 30 minutos
export const fillDay = ({ opensAt, closesAt, rows }) => {
  const filled = []
  let cursor = Date.parse(opensAt)
  const addFreeUntil = (end) => {
    for (; cursor < end; cursor += SLOT_MS) {
      filled.push({ kind: 'free', startsAt: new Date(cursor).toISOString() })
    }
  }
  for (const row of rows) {
    addFreeUntil(Date.parse(row.startsAt))
    filled.push(row)
    cursor = Date.parse(row.endsAt)
  }
  addFreeUntil(Date.parse(closesAt))
  return filled
}

// 'Segunda, 4 de janeiro'
export const formatDay = (day) =>
  capitalize(longFormatter.format(dayToDate(day)).replace('-feira', ''))

// 'segunda'
export const weekdayName = (day) => weekdayFormatter.format(dayToDate(day)).replace('-feira', '')

// 'Seg 4/1'
export const formatDayShort = (day) => {
  const date = dayToDate(day)
  const name = capitalize(shortFormatter.format(date).replace('.', ''))
  return `${name} ${date.getUTCDate()}/${date.getUTCMonth() + 1}`
}

// 'Segunda, 4 de janeiro, às 09:00', sem quebrar a linha entre "às" e a hora
export const formatMoment = (instant) =>
  `${formatDay(localDay(instant))}, às\u00a0${localTime(instant)}`
