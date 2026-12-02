import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  define: {
    __EXE_WEB_RELEASE__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || 'local'),
    __EXE_WEB_PRODUCTION__: JSON.stringify(process.env.VERCEL_ENV === 'production'
      && process.env.EXE_WEB_ANALYTICS_PRODUCTION_APPROVED === '1'
      && /^[a-f0-9]{40}$/.test(process.env.VERCEL_GIT_COMMIT_SHA || '')),
  },
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react()],
  // Shared root components must use the Mobile renderer's React instance.
  resolve: { dedupe: ['react', 'react-dom'] },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replaceAll('\\', '/')
          if (normalized.includes('/node_modules/three/')) return 'vendor-three'
          if (normalized.includes('/node_modules/@google/model-viewer/')) return 'vendor-model-viewer'
          if (normalized.includes('/node_modules/@supabase/')) return 'vendor-supabase'
          if (
            normalized.includes('/node_modules/react/')
            || normalized.includes('/node_modules/react-dom/')
            || normalized.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react'
          }
          if (normalized.includes('/node_modules/qrcode/') || normalized.includes('/node_modules/@vercel/analytics/')) {
            return 'vendor-utils'
          }
          if (normalized.includes('/src/game/chapter2-coffee/')) return 'chapter2-engine'
          if (normalized.includes('/src/game/chapter3-stocks/')) return 'chapter3-engine'
          if (normalized.includes('/src/game/chapter4-crisis/')) return 'chapter4-engine'
          if (normalized.includes('/src/game/chapter5-growth/')) return 'chapter5-engine'
          return undefined
        },
      },
    },
  },
  server: {
    port: 5174,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5173',
        changeOrigin: true,
      },
    },
  },
})
