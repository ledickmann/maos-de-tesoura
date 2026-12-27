import { describe, expect, it } from 'vitest'
import { validateBooking } from '@/utils/validation'

const message = 'Digite um nome de 2 a 40 letras.'

describe('nome do agendamento', () => {
  it.each(['Jo', 'Ana', '  Ana   Maria ', 'Ítalo', 'a'.repeat(40)])('aceita "%s"', (name) => {
    expect(validateBooking({ name })).toEqual({ isValid: true, errors: {} })
  })

  it.each(['', ' ', 'A', ' A ', 'a'.repeat(41)])('recusa "%s"', (name) => {
    expect(validateBooking({ name })).toEqual({ isValid: false, errors: { name: message } })
  })

  it('conta como o banco: emoji é um caractere e espaços repetidos são um só', () => {
    expect(validateBooking({ name: '😀' }).isValid).toBe(false)
    expect(validateBooking({ name: `${'a'.repeat(20)}     ${'b'.repeat(19)}` }).isValid).toBe(true)
  })
})
