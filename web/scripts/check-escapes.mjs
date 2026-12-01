// 抜け道の検査(npm test の最初のステップ。intra-deliver-portfolio の scripts/ci/verify の考え方): AI が検査を黙って外すのを止める。
// 並列の線(docs/進め方.md §1.1)が、落ちるテストや lint を外して緑にするのを防ぐ。外したいときは、外さずにオーケストレーターに頼む。
// todo と fixme は、共通の段が置いた「まだの行」(scripts/pending-rows.txt。デシジョン表の行の番号)だけに使え、一覧は減らすだけ
// (origin/main の一覧に無い番号を足すと落とす)。fixme の中身は空(`async () => {}`)だけ
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const PENDING_FILE = 'scripts/pending-rows.txt'
const readPending = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean)
const pending = new Set(readPending(readFileSync(join(root, PENDING_FILE), 'utf8')))

/** [名前, 当たる正規表現, 理由] */
const RULES = [
  ['lint を外す', /\b(?:oxlint|eslint)-disable/, 'lint の規則は外さない。規則が合わないなら .oxlintrc.json を直す(理由を書いて)'],
  ['型の検査を外す', /@ts-(?:ignore|nocheck|expect-error)/, '型の誤りは直す'],
  // it・test・describe の呼び出しの鎖(.each・.concurrent・test.describe を含む)の中の、飛ばす・絞る・失敗を期待する修飾
  ['テストを飛ばす', /\b(?:it|test|describe)(?:\.\w+)*\.(?:skip|only|skipIf|runIf|fails|todo|fixme)\b/, 'テストを飛ばさない・絞らない'],
]

/** まだの行の todo と fixme の正しい形(1 行で、題がまだの行の番号で始まり、fixme の中身は空) */
const ALLOWED = /^\s*(?:it\.todo\(\s*'([A-Z]{2,3}\d+) [^']*'\s*\)|test\.fixme\(\s*'([A-Z]{2,3}\d+) [^']*',\s*async \(\) => \{\}\s*\))\s*$/

export function escapes(line, rows = pending) {
  const m = line.match(ALLOWED)
  if (m) return rows.has(m[1] ?? m[2]) ? [] : ['まだの行の一覧に無い todo']
  return RULES.filter(([, re]) => re.test(line)).map(([name]) => name)
}

// 自己証明: 当たるべき見本と当たらない見本(検査そのものが壊れたら落とす)
const rows = new Set(['RS3', 'VS4'])
const SAMPLES = [
  ['// oxlint-disable-next-line no-console', ['lint を外す']],
  ['/* eslint-disable */', ['lint を外す']],
  ['// @ts-expect-error', ['型の検査を外す']],
  ["it.skip('x', () => {})", ['テストを飛ばす']],
  ["test.only('x', async () => {})", ['テストを飛ばす']],
  ["it.skipIf(true)('RW5 x', () => {})", ['テストを飛ばす']],
  ['it.skip.each([1])("x", () => {})', ['テストを飛ばす']],
  ['it.concurrent.only("x", () => {})', ['テストを飛ばす']],
  ["it.fails('x', () => {})", ['テストを飛ばす']],
  ["describe.todo('x')", ['テストを飛ばす']],
  ["test.describe.fixme('x', () => {})", ['テストを飛ばす']],
  ['  test.fixme()', ['テストを飛ばす']],
  ["it.todo('あとで書く')", ['テストを飛ばす']],
  ["it.todo('ZZ9 あとで')", ['まだの行の一覧に無い todo']],
  ["it.todo('RW3 一覧に無い行')", ['まだの行の一覧に無い todo']],
  ["test.fixme('VS4 中身がある', async () => { await x() })", ['テストを飛ばす']],
  ["it.todo('RS3 戻す先の履歴が無い → 404')", []],
  ["test.fixme('VS4 廃止したフィールドは出ない', async () => {})", []],
  ['const skip = items.skip(1)', []],
]
for (const [text, want] of SAMPLES) {
  const got = escapes(text, rows)
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`抜け道の検査の見本が合わない: ${text} → ${JSON.stringify(got)}(期待 ${JSON.stringify(want)})`)
}

const found = []

// まだの行の一覧は減らすだけ(origin/main に無い番号を足さない。origin/main が読めない所 = 初回の clone の前などでは見ない)
try {
  const base = new Set(readPending(execFileSync('git', ['show', `origin/main:web/${PENDING_FILE}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })))
  for (const r of pending) if (!base.has(r)) found.push(`${PENDING_FILE}: ${r} を足した(まだの行は減らすだけ。足すのはオーケストレーターが main で行う)`)
} catch {
  // origin/main の一覧が無い
}

const SKIP_DIRS = new Set(['node_modules', 'dist', '.wrangler', 'test-results', 'playwright-report'])
/** 生成したファイル(wrangler types が `eslint-disable` を書く) */
const GENERATED = new Set(['worker-configuration.d.ts'])
const files = readdirSync(root, { recursive: true })
  .map(String)
  .filter((f) => !f.split(/[\\/]/).some((part) => SKIP_DIRS.has(part)))
  .filter((f) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(f) && !GENERATED.has(f) && f !== join('scripts', 'check-escapes.mjs'))

for (const f of files) {
  readFileSync(join(root, f), 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const name of escapes(line)) found.push(`${f}:${i + 1} ${name}`)
    })
}
if (found.length > 0) {
  console.error(`抜け道(${found.length} 件。todo と fixme はまだの行の一覧の番号だけ・lint と型とテストは外さない):\n${found.join('\n')}`)
  process.exitCode = 1
} else {
  console.log(`抜け道の検査: ${files.length} ファイルに 0 件(見本 ${SAMPLES.length} 個のとおり・まだの行 ${pending.size} 行)`)
}
