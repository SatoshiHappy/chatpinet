// デシジョン表の行の検査(npm test の 2 つ目のステップ): docs/設計/データモデル.md の表の行の番号(EN1・RW3 など)が、
// テストの題(test/・e2e/ のファイルの中の文字)に少なくとも 1 回出るかを見る。表の各行をテストで少なくとも 1 回通すため。
// 共通の段が表を足し、線がまだ作っていない行は、その線のテストのファイルに it の todo か test の fixme(中身は空)で置く
// (落とさず、残りを数えて出す。置いてよい番号は scripts/pending-rows.txt。線は todo をテストに替え、一覧から消す = docs/進め方.md §1.1)
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const doc = readFileSync(join(root, '../docs/設計/データモデル.md'), 'utf8')
const rows = [...doc.matchAll(/^\| ([A-Z]{2,3}\d+) \|/gm)].map((m) => m[1])
if (rows.length === 0) throw new Error('表の行が見つからない(文書の形が変わった?)')

const texts = ['test', 'e2e']
  .flatMap((dir) => readdirSync(join(root, dir), { recursive: true }).map((f) => join(root, dir, String(f))))
  .filter((f) => /\.(test|spec)\.ts$/.test(f))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n')

const lines = texts.split('\n')
const todo = lines.filter((l) => /\.(todo|fixme)\(/.test(l)).join('\n')
const has = (text, r) => new RegExp(`\\b${r}\\b`).test(text)
const missing = rows.filter((r) => !has(texts, r))
const pending = rows.filter((r) => has(todo, r))
if (missing.length > 0) {
  console.error(`テストに出ない表の行(${missing.length} 件): ${missing.join(' ')}`)
  process.exitCode = 1
} else {
  console.log(`表の行の検査: ${rows.length} 行すべてがテストに出る${pending.length > 0 ? `(まだ todo の行 ${pending.length} 件: ${pending.join(' ')})` : ''}`)
}
