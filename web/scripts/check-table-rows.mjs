// デシジョン表の行の検査(npm test の 2 つ目のステップ): docs/設計/データモデル.md の表の行の番号(EN1・RW3 など)が、
// テストの題(test/・e2e/ のファイルの中の文字)に少なくとも 1 回出るかを見る。表の各行をテストで少なくとも 1 回通すため。
// 共通の段が表を足し、線がまだ作っていない行は scripts/pending-rows.txt に置き、テストのファイルには it の todo か test の fixme で置く
// (落とさず、残りを数えて出す。線はテストを書いたら一覧から消す = docs/進め方.md §1.1。一覧の差分はレビューが見る)。
// 飛ばしたテスト(todo・fixme・skip)の題は、一覧にある行のほかはテストに数えない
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

const pending = new Set(readFileSync(join(root, 'scripts/pending-rows.txt'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean))
const skipped = /\.(?:todo|fixme|skip)\b/
// テストの題の行(it・test・describe の呼び出しの行)だけを見る(コメントに番号を書いても数えない)
const done = texts
  .split('\n')
  .filter((l) => /\b(?:it|test|describe)\(/.test(l) && !skipped.test(l))
  .join('\n')
const has = (text, r) => new RegExp(`\\b${r}\\b`).test(text)
const missing = rows.filter((r) => !pending.has(r) && !has(done, r))
const finished = [...pending].filter((r) => has(done, r) && new RegExp(`['"\`]${r} `).test(done))
const unknown = [...pending].filter((r) => !rows.includes(r))
const errors = [
  ...(missing.length > 0 ? [`テストの無い表の行(${missing.length} 件): ${missing.join(' ')}`] : []),
  ...(finished.length > 0 ? [`テストを書いたのに pending-rows.txt に残っている行: ${finished.join(' ')}(一覧から消す)`] : []),
  ...(unknown.length > 0 ? [`pending-rows.txt にあるが表に無い行: ${unknown.join(' ')}`] : []),
]
if (errors.length > 0) {
  console.error(errors.join('\n'))
  process.exitCode = 1
} else {
  console.log(`表の行の検査: ${rows.length} 行のうち ${rows.length - pending.size} 行がテストに出る(まだの行 ${pending.size} 件${pending.size > 0 ? `: ${[...pending].join(' ')}` : ''})`)
}
