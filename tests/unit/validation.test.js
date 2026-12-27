import { describe, expect, it } from 'vitest'
import { validateBooking, validateContact, validateEmail } from '@/utils/validation'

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

describe('contato', () => {
  const valid = {
    name: 'Ana Souza',
    email: 'ana@exemplo.com',
    phone: '',
    subject: 'outros',
    message: 'Gostaria de saber mais.',
  }
  const errorsOf = (changes) => validateContact({ ...valid, ...changes }).errors

  it('aceita o formulário preenchido, sem telefone', () => {
    expect(validateContact(valid)).toEqual({ isValid: true, errors: {} })
  })

  it('recusa o assunto vazio', () => {
    expect(validateContact({ ...valid, subject: '' })).toEqual({
      isValid: false,
      errors: { subject: 'Escolha um assunto' },
    })
  })

  it('aceita mensagem de 10 a 500 caracteres', () => {
    const tooShort = { message: 'Mensagem deve ter pelo menos 10 caracteres' }
    const tooLong = { message: 'Mensagem deve ter no máximo 500 caracteres' }
    expect(errorsOf({ message: 'a'.repeat(9) })).toEqual(tooShort)
    expect(errorsOf({ message: 'a'.repeat(10) })).toEqual({})
    expect(errorsOf({ message: 'a'.repeat(500) })).toEqual({})
    expect(errorsOf({ message: 'a'.repeat(501) })).toEqual(tooLong)
  })

  it('usa a regra de e-mail da newsletter', () => {
    expect(errorsOf({ email: '' })).toEqual({ email: 'Email é obrigatório' })
    expect(errorsOf({ email: 'ana@' })).toEqual({ email: 'Email inválido' })
  })
})

describe('e-mail', () => {
  it.each(['ana@exemplo.com', 'ana.souza+site@loja.com.br'])('aceita "%s"', (email) => {
    expect(validateEmail(email)).toBe('')
  })

  it('pede o e-mail quando vem vazio', () => {
    expect(validateEmail('')).toBe('Email é obrigatório')
  })

  it.each(['ana', 'ana@', '@exemplo.com', 'ana@exemplo', 'ana souza@exemplo.com'])(
    'recusa "%s"',
    (email) => {
      expect(validateEmail(email)).toBe('Email inválido')
    },
  )
})
