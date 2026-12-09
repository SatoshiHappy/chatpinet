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
      miniflare: { bindings: { TEST_DECLARED: declared, ACCESS_TEAM_DOMAIN: 'https://test.cloudflareaccess.com', ACCESS_AUD: 'test-aud', AGENT_EMAILS: 'alice@example.com, Bob@Example.com, dave@example.com' } },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    // Vitest は既定で CSS を空の文字列に置き換える。枠の応答に入るトークンとビューの部品の CSS(shared の .css)は中身を読む
    css: { include: [/\/shared\/[a-z-]+\.css/] },
    setupFiles: ['./test/apply-migrations.ts'],
    // 結合テストは HTTP と DO の往復を何度も含む
    // 並列の線が同じ PC で走ると遅くなる(負荷の高い時に 20 秒を超えた)
    testTimeout: 60_000,
  },
})
