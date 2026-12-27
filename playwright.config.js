import { defineConfig } from '@playwright/test'
import { localEnv } from './tests/helpers/local.js'

const port = Number(process.env.E2E_PORT ?? 4173)

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.js',
  // Todos os testes usam a mesma agenda no banco local
  workers: 1,
  fullyParallel: false,
  timeout: 45_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${port}/maos-de-tesoura/`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'celular',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: 'yarn -s build && node tests/e2e/servidor-pages.mjs',
    url: `http://localhost:${port}/maos-de-tesoura/`,
    env: { ...localEnv, E2E_PORT: String(port) },
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
