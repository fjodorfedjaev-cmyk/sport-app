import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

// Сайт живёт по адресу https://<user>.github.io/sport-app/, поэтому base = '/sport-app/'.
// Для своего домена в будущем: BASE_PATH=/ npm run build
const base = process.env.BASE_PATH ?? '/sport-app/'

export default defineConfig({
  base,
  plugins: [
    react(),
    {
      // GitHub Pages не умеет «отдавать index.html на любой путь».
      // Копия index.html под именем 404.html решает это: прямые ссылки вроде /sport-app/settings работают.
      name: 'spa-fallback-404',
      apply: 'build',
      closeBundle() {
        const dist = fileURLToPath(new URL('./dist/', import.meta.url))
        copyFileSync(dist + 'index.html', dist + '404.html')
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0'),
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Библиотеки — отдельными файлами: меньше основной файл, и они дольше остаются в кэше браузера
        manualChunks: {
          react: ['react', 'react-dom', 'react-dom/client'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
})
