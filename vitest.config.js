import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import { localEnv } from './tests/helpers/local.js'

const shared = {
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
}

export default defineConfig({
  test: {
    projects: [
      { ...shared, test: { name: 'unit', include: ['tests/unit/**/*.test.js'], env: localEnv } },
      {
        ...shared,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.js'],
          env: localEnv,
          // Todos usam o mesmo banco
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
