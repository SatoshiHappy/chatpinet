import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { unstable_readConfig } from 'wrangler'
import { defineConfig } from 'vitest/config'

// DO の宣言と Cron の式(test/store.test.ts が固める。名前はデータの宛先 = 基盤 §3)
const wranglerConfig = unstable_readConfig({ config: './wrangler.jsonc' })
const declared = { durable_objects: wranglerConfig.durable_objects, migrations: wranglerConfig.migrations, crons: wranglerConfig.triggers.crons ?? [] }

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: { bindings: { TEST_DECLARED: declared } },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/apply-migrations.ts'],
    // 結合テストは HTTP と DO の往復を何度も含む
    testTimeout: 20_000,
  },
})
