import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: '/maos-de-tesoura/',
  plugins: [vue()], // Removido vueDevTools temporariamente
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: `
        @use "@/assets/styles/scss/variables.scss" as *;
        `,
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // O padrão do Vite 8 pede Safari 16.4 e Chrome 111. Este é o do Vite 6, para o site
    // continuar abrindo em celular antigo.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    outDir: process.env.DIST_DIR ?? 'dist',
    assetsDir: 'assets',
  },
})
