/**
 * Dias e horas sempre no fuso da barbearia, qualquer que seja o do aparelho.
 * Um dia é o texto 'AAAA-MM-DD'; um instante é um Date ou o texto ISO do banco.
 */

const TIME_ZONE = 'America/Sao_Paulo'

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

// 0 é domingo
export const weekday = (day) => dayToDate(day).getUTCDay()

// 'Segunda, 4 de janeiro'
export const formatDay = (day) =>
  capitalize(longFormatter.format(dayToDate(day)).replace('-feira', ''))

// 'Seg 4/1'
export const formatDayShort = (day) => {
  const date = dayToDate(day)
  const name = capitalize(shortFormatter.format(date).replace('.', ''))
  return `${name} ${date.getUTCDate()}/${date.getUTCMonth() + 1}`
}
