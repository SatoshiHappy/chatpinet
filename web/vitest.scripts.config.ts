// スクリプトのテスト(scripts/**/*.test.ts。node:sqlite と子のプロセスを使うので Node で走らせる)。Worker の結合テストは vitest.config.ts。kakeibo の同じ名前の設定を元にした
import { defineConfig } from 'vitest/config'

export default defineConfig({ test: { include: ['scripts/**/*.test.ts'], environment: 'node', testTimeout: 60_000 } })
