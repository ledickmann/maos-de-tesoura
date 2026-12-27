// Falha se achar uma chave secreta do Supabase nos arquivos do Git ou no dist/.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
  encoding: 'utf8',
})
  .split('\0')
  .filter((file) => file && existsSync(file))
const built = existsSync('dist')
  ? readdirSync('dist', { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
  : []

// Chave nova com valor, ou JWT antigo cujo conteúdo diz service_role
const isServiceJwt = (jwt) => {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')).role === 'service_role'
  } catch {
    return false
  }
}
const problems = [...tracked, ...built].filter((file) => {
  const text = readFileSync(file, 'latin1')
  return (
    /sb_secret_[A-Za-z0-9_-]{10,}/.test(text) ||
    /service_role['"]?\s*[:=]\s*['"]?[A-Za-z0-9._-]{20,}/i.test(text) ||
    (text.match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g) ?? []).some(isServiceJwt)
  )
})

if (problems.length > 0) {
  console.error(`Chave secreta em: ${problems.join(', ')}`)
  process.exit(1)
}
console.log(`Nenhuma chave secreta em ${tracked.length} arquivos do Git e ${built.length} do dist/`)
