// O GitHub Pages não sabe que o site é uma SPA: recarregar uma rota interna dá
// 404. Depois do build, copia o index.html para 404.html, que o Pages devolve em
// qualquer endereço desconhecido, e para <rota>.html de cada rota fixa, que assim
// responde 200. As rotas são lidas do roteador, para nenhuma ficar esquecida.
import { copyFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dist = resolve(root, process.env.DIST_DIR ?? 'dist')

const router = readFileSync(join(root, 'src/router/index.js'), 'utf8')
const routes = [...router.matchAll(/path:\s*'\/([a-z0-9-]+)'/g)].map((match) => match[1])
if (routes.length === 0) throw new Error('Nenhuma rota fixa encontrada em src/router/index.js')

const index = join(dist, 'index.html')
for (const name of ['404', ...routes]) copyFileSync(index, join(dist, `${name}.html`))
console.log(`Fallback do Pages: 404.html e ${routes.map((route) => `${route}.html`).join(', ')}`)
