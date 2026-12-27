// Chama ping() no Supabase e falha se a resposta não vier, se a limpeza estiver
// parada há mais de 1 dia, se a agenda estiver sem exemplos ou se sobrarem menos
// de 10% dos horários.
import { existsSync } from 'node:fs'

if (!process.env.VITE_SUPABASE_URL && existsSync('.env')) process.loadEnvFile('.env')
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = process.env

const ask = async () => {
  const response = await fetch(`${url}/rest/v1/rpc/ping`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`Resposta ${response.status}: ${await response.text()}`)
  return response.json()
}

// Uma falha passageira de rede não deve virar e-mail
let status
for (let attempt = 1; ; attempt++) {
  try {
    status = await ask()
    break
  } catch (error) {
    console.error(`Tentativa ${attempt}: ${error.message}`)
    if (attempt === 3) process.exit(1)
    await new Promise((resolve) => setTimeout(resolve, 10_000))
  }
}
console.log(status)

const problems = []
const hoursSinceCleanup = (Date.now() - Date.parse(status.last_cleanup)) / 3_600_000
if (!(hoursSinceCleanup < 24)) {
  problems.push(`Limpeza parada. Último sucesso: ${status.last_cleanup ?? 'nunca'}`)
}
if (!status.has_examples) {
  problems.push('O próximo dia aberto está sem horários de exemplo')
}
if (!(status.free_slots >= status.total_slots * 0.1)) {
  problems.push(`Agenda quase lotada: ${status.free_slots} livres de ${status.total_slots}`)
}
if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
