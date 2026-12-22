import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import type { PluginOption } from 'vite'
import jsonSlice from './vite-json-slice'

// https://vite.dev/config/
const VENDOR_CHUNKS: Record<string, string[]> = {
  'framer-motion': ['framer-motion', 'motion-dom', 'motion-utils'],
  i18n: ['i18next', 'react-i18next', 'i18next-browser-languagedetector'],
  markdown: ['react-markdown'],
  sanitize: ['dompurify'],
  icons: ['lucide-react'],
  router: ['react-router-dom', 'react-router'],
  vendor: ['clsx', 'tailwind-merge', 'class-variance-authority'],
}

export default defineConfig(async () => {
  const plugins: PluginOption[] = [react(), jsonSlice()]

  if (process.env.ANALYZE) {
    const { visualizer } = await import('rollup-plugin-visualizer')
    plugins.push(
      visualizer({
        open: true,
        filename: 'dist/stats.html',
        gzipSize: true,
      }) as PluginOption,
    )
  }

  return {
    plugins,
    // 로컬 개발: /api는 server/index.ts(기본 3001)로 넘긴다
    server: { proxy: { '/api': 'http://127.0.0.1:3001' } },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('/node_modules/')) return
            // react 를 따로 묶지 않으면 jsx-runtime 이 framer-motion 청크에 들어가 모든 페이지가 그 청크를 먼저 받는다
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
            for (const [chunk, pkgs] of Object.entries(VENDOR_CHUNKS)) {
              if (pkgs.some((p) => id.includes(`/node_modules/${p}/`))) return chunk
            }
          },
        },
      },
    },
  }
})
