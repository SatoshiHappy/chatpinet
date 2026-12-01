// 抜け道の検査(npm test の最初のステップ。intra-deliver-portfolio の scripts/ci/verify の考え方): AI が検査を黙って外すのを止める。
// 並列の線(docs/進め方.md §1.1)が、落ちるテストや lint を外して緑にするのを防ぐ。外したいときは、外さずにオーケストレーターに頼む
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** [名前, 当たる正規表現, 理由]。テストの .todo と .fixme は、デシジョン表の行の番号で始まる題だけ許す(共通の段が置く = 表の行の検査が数える) */
const RULES = [
  ['lint を外す', /\b(?:oxlint|eslint)-disable/, 'lint の規則は外さない。規則が合わないなら .oxlintrc.json を直す(理由を書いて)'],
  ['型の検査を外す', /@ts-(?:ignore|nocheck|expect-error)/, '型の誤りは直す'],
  ['テストを飛ばす', /\b(?:it|test|describe)\.(?:skip|only)\(/, 'テストを飛ばさない・絞らない'],
  ['表の行でない todo', /\b(?:it|test)\.(?:todo|fixme)\(\s*['"`](?![A-Z]{2,3}\d+ )/, 'todo と fixme はデシジョン表の行(例: RS3)だけに使う'],
]

export function escapes(text) {
  return RULES.filter(([, re]) => re.test(text)).map(([name]) => name)
}

// 自己証明: 当たるべき見本と当たらない見本(検査そのものが壊れたら落とす)
const SAMPLES = [
  ['// oxlint-disable-next-line no-console', ['lint を外す']],
  ['// @ts-expect-error', ['型の検査を外す']],
  ["it.skip('x', () => {})", ['テストを飛ばす']],
  ["test.only('x', async () => {})", ['テストを飛ばす']],
  ["it.todo('あとで書く')", ['表の行でない todo']],
  ["it.todo('RS3 戻す先の履歴が無い → 404')", []],
  ["test.fixme('VS4 廃止したフィールドは出ない', async () => {})", []],
  ['const skip = items.skip(1)', []],
]
for (const [text, want] of SAMPLES) {
  const got = escapes(text)
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`抜け道の検査の見本が合わない: ${text} → ${JSON.stringify(got)}(期待 ${JSON.stringify(want)})`)
}

const root = new URL('..', import.meta.url).pathname
const files = ['worker', 'src', 'shared', 'test', 'e2e', 'dev', 'scripts']
  .flatMap((dir) => readdirSync(join(root, dir), { recursive: true }).map((f) => join(dir, String(f))))
  .filter((f) => /\.(ts|tsx|mjs)$/.test(f) && f !== join('scripts', 'check-escapes.mjs'))

const found = []
for (const f of files) {
  readFileSync(join(root, f), 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const name of escapes(line)) found.push(`${f}:${i + 1} ${name}: ${RULES.find(([n]) => n === name)[2]}`)
    })
}
if (found.length > 0) {
  console.error(`抜け道(${found.length} 件):\n${found.join('\n')}`)
  process.exitCode = 1
} else {
  console.log(`抜け道の検査: ${files.length} ファイルに 0 件(見本 ${SAMPLES.length} 個のとおり)`)
}
