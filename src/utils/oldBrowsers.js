/**
 * Completa o que falta em celular antigo (iPhone até o iOS 15, por exemplo). O Vite adapta
 * a sintaxe para esses navegadores, mas não cria funções que eles não têm. Importado
 * primeiro no main.js, vale para o site e para as bibliotecas.
 */

const add = (target, name, value) => {
  if (name in target) return
  Object.defineProperty(target, name, { value, configurable: true, writable: true })
}

add(Object, 'hasOwn', (object, key) => Object.prototype.hasOwnProperty.call(object, key))

add(Array.prototype, 'at', function at(index) {
  const position = Math.trunc(index) || 0
  return this[position < 0 ? this.length + position : position]
})

add(AbortSignal, 'timeout', (milliseconds) => {
  const controller = new AbortController()
  setTimeout(() => controller.abort(), milliseconds)
  return controller.signal
})

// Versão 4: tudo sorteado, menos os dígitos que marcam a versão e o formato
add(crypto, 'randomUUID', () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
})
