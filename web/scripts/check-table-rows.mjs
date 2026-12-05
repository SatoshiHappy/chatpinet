// デシジョン表の行の検査(npm test の 2 つ目のステップ): 表の行の番号(EN1・RW3・LV2 など)が、テストの題に少なくとも 1 回出るかを見る。表の各行をテストで少なくとも 1 回通すため。
// 表と、行を数えるテストの置き場(kakeibo の check-table-rows と同じ分け方):
// - docs/設計/データモデル.md(業務の規則)= Worker の結合テスト(test/)と E2E(e2e/)
// - docs/仕様/見た目.md(画面の規則)= 画面の単体テスト(src/**/*.test.ts)。DOM を通さないと確かめられない表(E2E_TABLES)だけ E2E
// 共通の段が表を足し、線がまだ作っていない行は scripts/pending-rows.txt に置き、テストのファイルには it の todo か test の fixme で置く
// (落とさず、残りを数えて出す。線はテストを書いたら一覧から消す = docs/進め方.md §1.1。一覧の差分はレビューが見る)。
// 飛ばしたテスト(todo・fixme・skip)の題は、一覧にある行のほかはテストに数えない
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
/** 見た目.md の表のうち、E2E で通すもの(見た目.md の「画面の表」に書いた分け方) */
const E2E_TABLES = new Set(['LP', 'LM', 'RX', 'PK'])

const rowsOf = (path) => [...readFileSync(join(root, path), 'utf8').matchAll(/^\| ([A-Z]{2,3}\d+) \|/gm)].map((m) => m[1])
const tableOf = (row) => row.replace(/\d+$/, '')
const model = rowsOf('../docs/設計/データモデル.md')
const look = rowsOf('../docs/仕様/見た目.md')
if (model.length === 0 || look.length === 0) throw new Error('表の行が見つからない(文書の形が変わった?)')
const twice = model.filter((r) => look.includes(r))
if (twice.length > 0) throw new Error(`データモデルと見た目で同じ番号の行: ${twice.join(' ')}`)
const rows = [...model, ...look]

/** dir の下のテストのファイル(.test.ts・.spec.ts)の中身 */
const textOf = (dir) =>
  readdirSync(join(root, dir), { recursive: true })
    .map((f) => join(root, dir, String(f)))
    .filter((f) => /\.(test|spec)\.ts$/.test(f))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n')
const texts = { worker: textOf('test'), e2e: textOf('e2e'), unit: textOf('src') }
/** その行を数えるテストの中身 */
const sourceOf = (row) => (model.includes(row) ? `${texts.worker}\n${texts.e2e}` : E2E_TABLES.has(tableOf(row)) ? texts.e2e : texts.unit)

const pending = new Set(
  readFileSync(join(root, 'scripts/pending-rows.txt'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean),
)
// テストの題(it・test・describe の呼び出しの最初の文字の引数)だけを見る(コメントに番号を書いても数えない。整形で題が次の行に折り返っても読む)。
// 飛ばしたテスト(.todo・.fixme・.skip)の題は数えない
const CALL = /\b(?:it|test|describe)((?:\.\w+)*)(?:\.each\([^)]*\))?\(\s*(['"`])((?:\\.|(?!\2)[\s\S])*)\2/g
const titles = (text) =>
  [...text.matchAll(CALL)]
    .filter((m) => !/\.(?:todo|fixme|skip)\b/.test(m[1]))
    .map((m) => `'${m[3]}`)
    .join('\n')
const done = new Map(rows.map((r) => [r, titles(sourceOf(r))]))
const has = (r) => new RegExp(`\\b${r}\\b`).test(done.get(r) ?? '')
const missing = rows.filter((r) => !pending.has(r) && !has(r))
const finished = [...pending].filter((r) => has(r) && new RegExp(`['"\`]${r} `).test(done.get(r) ?? ''))
const unknown = [...pending].filter((r) => !rows.includes(r))
const errors = [
  ...(missing.length > 0 ? [`テストの無い表の行(${missing.length} 件。見た目.md の表は単体テスト、${[...E2E_TABLES].join('・')} は E2E): ${missing.join(' ')}`] : []),
  ...(finished.length > 0 ? [`テストを書いたのに pending-rows.txt に残っている行: ${finished.join(' ')}(一覧から消す)`] : []),
  ...(unknown.length > 0 ? [`pending-rows.txt にあるが表に無い行: ${unknown.join(' ')}`] : []),
]
if (errors.length > 0) {
  console.error(errors.join('\n'))
  process.exitCode = 1
} else {
  console.log(`表の行の検査: ${rows.length} 行のうち ${rows.length - pending.size} 行がテストに出る(まだの行 ${pending.size} 件${pending.size > 0 ? `: ${[...pending].join(' ')}` : ''})`)
}
