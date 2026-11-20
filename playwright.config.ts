import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 90_000,
  use: {
    baseURL: process.env.PAAREDI_TEST_ORIGIN ?? 'http://127.0.0.1:5173',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    trace: 'retain-on-failure',
  },
})
