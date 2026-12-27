import { execFileSync } from 'node:child_process'
import './local.js'

// SQL como dono do banco LOCAL, para preparar e conferir cenários.
// Devolve as linhas, com as colunas separadas por "|".
export function sql(query) {
  const output = execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_maos-de-tesoura',
      'psql',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
    ],
    { input: query, encoding: 'utf8' },
  )
  return output.split('\n').filter(Boolean)
}

// Tira do banco local tudo o que visitantes criaram
export function clearVisitors() {
  sql('delete from auth.users where is_anonymous;')
}
