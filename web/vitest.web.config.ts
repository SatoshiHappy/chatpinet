// 画面の側の単体テスト(計算と規則だけ。DOM を使わない)。Worker の結合テストは vitest.config.ts
import { defineConfig } from 'vitest/config'

// css: Vitest は既定で CSS を空の文字列に置き換える。テーマのコントラストのテスト(src/theme.test.ts)などが styles.css とトークン・ビューの部品の CSS(shared)の中身を読むので、それだけ処理する
export default defineConfig({ test: { include: ['src/**/*.test.ts'], environment: 'node', css: { include: [/\/src\/styles\.css/, /\/shared\/[a-z-]+\.css/] } } })
