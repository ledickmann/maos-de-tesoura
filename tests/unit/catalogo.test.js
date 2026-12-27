import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { professionals, services } from '@/data/catalog'

const folder = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
const migrations = readdirSync(folder)
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .map((file) => readFileSync(folder + file, 'utf8'))
  .join('\n')

// Linhas dos INSERT de uma tabela, como objetos { coluna: valor }
function seededRows(table) {
  const inserts = migrations.matchAll(
    new RegExp(`insert into public\\.${table}\\s*\\(([^)]*)\\)\\s*values([^;]*);`, 'gi'),
  )
  return [...inserts].flatMap(([, columnList, values]) => {
    const columns = columnList.split(',').map((column) => column.trim())
    return [...values.matchAll(/\(([^)]*)\)/g)].map(([, tuple]) => {
      const cells = [...tuple.matchAll(/'((?:[^']|'')*)'|(\d+)/g)].map(([, text, number]) =>
        number === undefined ? text.replaceAll("''", "'") : Number(number),
      )
      return Object.fromEntries(columns.map((column, index) => [column, cells[index]]))
    })
  })
}

describe('catálogo do site igual aos dados iniciais do banco', () => {
  it('serviços: id, nome, duração e preço', () => {
    expect(seededRows('services')).toEqual(
      services.map(({ id, name, duration, price }) => ({
        id,
        name,
        duration_min: duration,
        price_cents: Math.round(price * 100),
      })),
    )
  })

  it('equipe: id e nome', () => {
    expect(seededRows('professionals')).toEqual(professionals.map(({ id, name }) => ({ id, name })))
  })

  it('quem faz o quê', () => {
    expect(seededRows('professional_services')).toEqual(
      professionals.flatMap(({ id, serviceIds }) =>
        serviceIds.map((serviceId) => ({ professional_id: id, service_id: serviceId })),
      ),
    )
  })
})
