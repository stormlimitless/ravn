import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'
import 'dotenv/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
      TEST_DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
      RAVN_ENCRYPTION_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
      SESSION_SECRET: 'test-session-secret',
      PUBLIC_URL: 'http://localhost:3000',
    },
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
