/**
 * Sistema de validação para formulários
 */

export const INVALID_NAME_MESSAGE = 'Digite um nome de 2 a 40 letras.'

// O único texto que a pessoa digita ao agendar. O resto vem de botões.
export const validateBooking = ({ name }) => {
  const errors = {}

  // Espaços a mais não contam, como na função do banco
  const { length } = [...name.trim().replace(/\s+/g, ' ')]
  if (length < 2 || length > 40) {
    errors.name = INVALID_NAME_MESSAGE
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  }
}

export const MESSAGE_MAX_LENGTH = 500

// Devolve o texto do erro, ou vazio quando o e-mail serve
export const validateEmail = (email) => {
  if (!email) return 'Email é obrigatório'
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '' : 'Email inválido'
}

export const validateContact = (contactData) => {
  const errors = {}

  if (!contactData.name || contactData.name.trim().length < 2) {
    errors.name = 'Nome deve ter pelo menos 2 caracteres'
  }

  const emailError = validateEmail(contactData.email)
  if (emailError) {
    errors.email = emailError
  }

  if (!contactData.subject) {
    errors.subject = 'Escolha um assunto'
  }

  if (!contactData.message || contactData.message.trim().length < 10) {
    errors.message = 'Mensagem deve ter pelo menos 10 caracteres'
  } else if (contactData.message.length > MESSAGE_MAX_LENGTH) {
    errors.message = `Mensagem deve ter no máximo ${MESSAGE_MAX_LENGTH} caracteres`
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  }
}

export const formatPhone = (phone) => {
  const cleaned = phone.replace(/\D/g, '')

  if (cleaned.length === 11) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 7)}-${cleaned.slice(7)}`
  } else if (cleaned.length === 10) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 6)}-${cleaned.slice(6)}`
  }

  return phone
}
