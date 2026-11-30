// E2E: WebKit を iPhone 17e の幅(390×844)で動かす(基盤 §2)。手元の Worker・DO と開発用のログイン(dev/access-plugin.ts)で動く。
// 初回は npm run dev:setup が要る
import { defineConfig } from '@playwright/test'

const port = Number(process.env.DEV_PORT ?? 5173)

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  reporter: 'list',
  retries: process.env.CI ? 1 : 0,
  expect: { timeout: 15_000 },
  timeout: 60_000,
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: { command: 'npm run dev', url: `http://127.0.0.1:${port}`, reuseExistingServer: true, timeout: 120_000 },
  projects: [{ name: 'iphone-17e-390', use: { browserName: 'webkit', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'ja-JP' } }],
})
