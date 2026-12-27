import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// O arquivo não importa nada, e assim roda direto: o import do Vitest usa as funções tiradas
const run = new Function(
  readFileSync(new URL('../../src/utils/oldBrowsers.js', import.meta.url), 'utf8'),
)

// Cada função é tirada e recriada pelo arquivo, como num navegador que não a tem
const missing = [
  [Object, 'hasOwn'],
  [Array.prototype, 'at'],
  [AbortSignal, 'timeout'],
  [Object.getPrototypeOf(crypto), 'randomUUID'],
]
let originals

beforeEach(() => {
  originals = missing.map(([target, name]) => Object.getOwnPropertyDescriptor(target, name))
  for (const [target, name] of missing) delete target[name]
  run()
})

afterEach(() => {
  delete crypto.randomUUID
  missing.forEach(([target, name], index) => Object.defineProperty(target, name, originals[index]))
})

it('Object.hasOwn vê só o que é do próprio objeto', () => {
  expect(Object.hasOwn({ a: undefined }, 'a')).toBe(true)
  expect(Object.hasOwn({}, 'toString')).toBe(false)
  expect(Object.hasOwn(Object.create(null), 'a')).toBe(false)
})

it('Array.at conta do começo e do fim, e não aparece num for...in', () => {
  const list = ['a', 'b', 'c']
  expect([0, 2, -1, -3, 3, -4, undefined].map((index) => list.at(index))).toEqual([
    'a',
    'c',
    'c',
    'a',
    undefined,
    undefined,
    'a',
  ])
  expect(Object.keys(Array.prototype)).toEqual([])
})

it('AbortSignal.timeout cancela só depois do prazo', () => {
  vi.useFakeTimers()
  const signal = AbortSignal.timeout(8000)
  vi.advanceTimersByTime(7999)
  expect(signal.aborted).toBe(false)
  vi.advanceTimersByTime(1)
  expect(signal.aborted).toBe(true)
  vi.useRealTimers()
})

it('crypto.randomUUID cria ids da versão 4, sem repetir', () => {
  const ids = Array.from({ length: 1000 }, () => crypto.randomUUID())
  for (const id of ids) {
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  }
  expect(new Set(ids).size).toBe(1000)
})

it('não troca o que o navegador já tem', () => {
  const own = () => 'do navegador'
  Object.hasOwn = own
  run()
  expect(Object.hasOwn).toBe(own)
})
