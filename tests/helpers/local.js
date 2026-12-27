// Os testes criam e apagam dados: só podem rodar no banco local, nunca no
// projeto real, que é para onde o .env versionado aponta.
export const LOCAL_URL = process.env.SUPABASE_LOCAL_URL ?? 'http://127.0.0.1:54321'

// Chave pública padrão de todo `supabase start`; não é segredo
export const LOCAL_KEY =
  process.env.SUPABASE_LOCAL_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'

export function assertLocal(url) {
  if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) {
    throw new Error(`Testes só rodam no banco local. Endereço recusado: ${url}`)
  }
}

assertLocal(LOCAL_URL)

// Vencem o .env no Vite, no build e nos testes
export const localEnv = {
  VITE_SUPABASE_URL: LOCAL_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: LOCAL_KEY,
}
