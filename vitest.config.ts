import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import jsonSlice from './vite-json-slice'

export default defineConfig({
  plugins: [react(), jsonSlice()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/test/**',
        'src/main.tsx',
        'src/i18n/**',
        'src/data/**',
        'src/types/**',
      ],
    },
  },
})
