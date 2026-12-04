import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { apiPort, frontendPort } from './scripts/local-ports.mjs'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    watch: { ignored: ['**/archive/**'] },
    host: '127.0.0.1',
    port: frontendPort(),
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${apiPort()}` },
  },
  optimizeDeps: { entries: ['index.html'] },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
