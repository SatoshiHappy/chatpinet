// E2E: WebKit を iPhone 17e の幅(390×844)で動かす(基盤 §2)。手元の Worker・DO と開発用のログイン(dev/access-plugin.ts)で動く。
// 初回は npm run dev:setup が要る
import { defineConfig } from '@playwright/test'

const port = Number(process.env.DEV_PORT ?? 5173)

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  reporter: 'list',
  retries: process.env.CI ? 1 : 0,
  // 待ち時間は機械の負荷に合わせて長めにする(2026-12-03。並列の線が同じ PC で動くと、1 件 60 秒・待ち 15 秒では
  // 通るはずのテストが時間切れで落ちた = 2A・4B・オーケストレーターの 3 か所。流し直すと通る)
  expect: { timeout: 30_000 },
  timeout: 120_000,
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: { command: 'npm run dev', url: `http://127.0.0.1:${port}`, reuseExistingServer: true, timeout: 120_000 },
  projects: [{ name: 'iphone-17e-390', use: { browserName: 'webkit', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'ja-JP' } }],
})
