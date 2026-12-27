// Serve o dist/ como o GitHub Pages: acha /servicos em servicos.html e devolve
// 404.html com status 404 no que não existe. O `vite preview` esconde esse erro.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'

const base = '/maos-de-tesoura/'
const dist = resolve(import.meta.dirname, '../..', process.env.DIST_DIR ?? 'dist')
const port = Number(process.env.E2E_PORT ?? 4173)

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
}

const isFile = (path) => existsSync(path) && statSync(path).isFile()

createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  if (!pathname.startsWith(base)) {
    response.writeHead(302, { location: base }).end()
    return
  }
  const relative = normalize(decodeURIComponent(pathname.slice(base.length))).replace(
    /^(\.\.[/\\])+/,
    '',
  )
  const path = join(dist, relative)
  const found = [path, `${path}.html`, join(path, 'index.html')].find(isFile)
  const file = found ?? join(dist, '404.html')
  response.writeHead(found ? 200 : 404, {
    'content-type': types[extname(file)] ?? 'application/octet-stream',
  })
  createReadStream(file).pipe(response)
}).listen(port, () => console.log(`Pages de teste em http://localhost:${port}${base}`))
