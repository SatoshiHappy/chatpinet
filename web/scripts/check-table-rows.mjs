// デシジョン表の行の検査(npm test の 2 つ目のステップ): docs/設計/データモデル.md の表の行の番号(EN1・RW3 など)が、
// テストの題(test/・e2e/ のファイルの中の文字)に少なくとも 1 回出るかを見る。表の各行をテストで少なくとも 1 回通すため
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const doc = readFileSync(join(root, '../docs/設計/データモデル.md'), 'utf8')
const rows = [...doc.matchAll(/^\| ([A-Z]{2,3}\d+) \|/gm)].map((m) => m[1])
if (rows.length === 0) throw new Error('表の行が見つからない(文書の形が変わった?)')

const texts = ['test', 'e2e']
  .flatMap((dir) => readdirSync(join(root, dir), { recursive: true }).map((f) => join(root, dir, String(f))))
  .filter((f) => /\.(test|spec)\.ts$/.test(f))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n')

const missing = rows.filter((r) => !new RegExp(`\\b${r}\\b`).test(texts))
if (missing.length > 0) {
  console.error(`テストに出ない表の行(${missing.length} 件): ${missing.join(' ')}`)
  process.exitCode = 1
} else {
  console.log(`表の行の検査: ${rows.length} 行すべてがテストに出る`)
}
