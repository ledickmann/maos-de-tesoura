/**
 * O evento de calendário de um agendamento: o endereço do Google Agenda e o arquivo
 * .ics (RFC 5545). Os instantes vão em UTC, e cada calendário mostra no fuso dele.
 * O nome da pessoa não entra em nenhum dos dois.
 */

import { getProfessional, getService } from '@/data/catalog'

const MINUTE_MS = 60 * 1000
const MAX_LINE_BYTES = 75

// '20270104T130000Z'
const utcStamp = (instant) => new Date(instant).toISOString().replace(/[-:]|\.\d{3}/g, '')

const toEvent = ({ serviceId, professionalId, startsAt }) => {
  const service = getService(serviceId)
  // O fim é o do serviço, e não o dos blocos de 30 minutos que ele ocupa na agenda
  const endsAt = Date.parse(startsAt) + service.duration * MINUTE_MS
  return {
    title: `Demonstração: ${service.name}, Mãos de Tesoura`,
    start: utcStamp(startsAt),
    end: utcStamp(endsAt),
    location: 'Barbearia de demonstração, sem atendimento de verdade',
    description: [
      'Este horário é uma demonstração: não há atendimento de verdade.',
      `Barbeiro: ${getProfessional(professionalId).name}`,
    ].join('\n'),
  }
}

export const googleCalendarUrl = (booking) => {
  const { title, start, end, location, description } = toEvent(booking)
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${start}/${end}`,
    ctz: 'America/Sao_Paulo',
    details: description,
    location,
  })
  return `https://calendar.google.com/calendar/render?${params}`
}

const escapeText = (text) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')

// O limite é em bytes, e uma letra com acento ocupa dois: ela não pode ser partida
const foldLine = (line) => {
  const encoder = new TextEncoder()
  let folded = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > MAX_LINE_BYTES) {
      folded += '\r\n '
      size = 1
    }
    folded += char
    size += bytes
  }
  return folded
}

// O UID é sempre o mesmo: salvar de novo depois de remarcar atualiza o evento, em vez
// de criar outro, nos calendários que respeitam isso
export const icsFile = (booking) => {
  const { title, start, end, location, description } = toEvent(booking)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mãos de Tesoura//Demonstração//PT-BR',
    'BEGIN:VEVENT',
    `UID:${booking.id}@maos-de-tesoura`,
    `DTSTAMP:${utcStamp(Date.now())}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeText(title)}`,
    `LOCATION:${escapeText(location)}`,
    `DESCRIPTION:${escapeText(description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map((line) => `${foldLine(line)}\r\n`).join('')
}
