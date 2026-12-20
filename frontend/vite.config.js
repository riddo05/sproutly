import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: false,
      },
      '/accounts': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: false,
      },
      '/privacy': { target: 'http://127.0.0.1:8000', changeOrigin: false },
      '/terms': { target: 'http://127.0.0.1:8000', changeOrigin: false },
      '/cookies': { target: 'http://127.0.0.1:8000', changeOrigin: false },
      '/welcome': { target: 'http://127.0.0.1:8000', changeOrigin: false },
    },
  },
})
