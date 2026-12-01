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

/**
 * [名前, 当たる正規表現, 理由]。止めるのは、線が普段使う書き方(外したことが分かる書き方)。わざと隠す書き方(テストの設定の
 * exclude・別名の test など)は機械で追い切れないので、レビューが受ける(web/CLAUDE.md の表)
 */
const RULES = [
  ['lint を外す', /\b(?:oxlint|eslint)-disable/, 'lint の規則は外さない。規則が合わないなら .oxlintrc.json を直す(理由を書いて)'],
  ['型の検査を外す', /@ts-(?:ignore|nocheck|expect-error)/, '型の誤りは直す'],
  // どの名前の呼び出しでも(it・test・describe・suite・ctx・testInfo・test.extend の別名)、飛ばす・絞る・失敗を期待する修飾。分割代入の skip() も
  // (expect.fail・assert.fail は失敗させる確かめなので除く)
  ['テストを飛ばす', /(?<!\b(?:expect|assert))\.(?:skip|only|skipIf|runIf|fails|fail|todo|fixme)\b\s*[(.]|(?<![.\w])skip\s*\(/, 'テストを飛ばさない・絞らない'],
  // vitest のテストのオプション({ skip: true } など)
  ['テストを飛ばす(オプション)', /\b(?:skip|only|todo|fails)\s*:\s*true\b/, 'テストを飛ばさない・絞らない'],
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
  ["it('RW5 x', (ctx) => { ctx.skip() })", ['テストを飛ばす']],
  ["it('RW5 x', ({ skip }) => { skip() })", ['テストを飛ばす']],
  ['  testInfo.fixme()', ['テストを飛ばす']],
  ["suite.skip('x', () => {})", ['テストを飛ばす']],
  ["myTest.skip('x', async () => {})", ['テストを飛ばす']],
  ['const skipped = items.filter((x) => x.skipped)', []],
  ["it('RW5 x', ({ skip }) => { skip('あとで') })", ['テストを飛ばす']],
  ["it('RW5 x', { skip: true }, async () => {})", ['テストを飛ばす(オプション)']],
  ["it('RW5 x', { fails: true }, async () => {})", ['テストを飛ばす(オプション)']],
  ["expect.fail('ここに来ない')", []],
  ['assert.fail()', []],
]
for (const [text, want] of SAMPLES) {
  const got = escapes(text, rows)
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`抜け道の検査の見本が合わない: ${text} → ${JSON.stringify(got)}(期待 ${JSON.stringify(want)})`)
}

const found = []

// まだの行の一覧は減らすだけ: 線のブランチでは、main から分かれた所(merge-base)の一覧に無い番号を足せない。
// main で足すのはオーケストレーター(共通の段)なので、main では見ない。origin/main が無い(clone する前の手元など)ときは見ないと書く
// CI(環境変数 CI)では origin/main が無ければ落とす(CI は fetch-depth: 0 で main も取る = .github/workflows/ci.yml)
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const tryGit = (...args) => {
  try {
    return git(...args)
  } catch {
    return null
  }
}
const branch = tryGit('rev-parse', '--abbrev-ref', 'HEAD')
const hasOrigin = tryGit('rev-parse', '--verify', '--quiet', 'origin/main') !== null
if (branch === null) {
  if (process.env.CI) throw new Error('抜け道の検査: git の作業木でない(CI では git の中で走らせる)')
  console.log('抜け道の検査: git の作業木でないので、まだの行の一覧の増え方は見ない')
} else if (branch === 'main') {
  // 共通の段(オーケストレーター)が main で足す。線は main で作業しない(docs/進め方.md §1.1)
} else if (!hasOrigin) {
  if (process.env.CI) throw new Error('抜け道の検査: CI で origin/main が無い(checkout の fetch-depth を 0 にする)')
  console.log('抜け道の検査: origin/main が無いので、まだの行の一覧の増え方は見ない')
} else {
  const base = tryGit('merge-base', 'HEAD', 'origin/main')
  if (base === null) throw new Error('抜け道の検査: main との分かれ目が見つからない(main に rebase する)')
  const baseList = tryGit('show', `${base}:web/${PENDING_FILE}`)
  if (baseList === null) throw new Error(`抜け道の検査: 分かれ目に ${PENDING_FILE} が無い(main に rebase する)`)
  const baseRows = new Set(readPending(baseList))
  for (const r of pending) if (!baseRows.has(r)) found.push(`${PENDING_FILE}: ${r} を足した(まだの行は減らすだけ。足すのはオーケストレーターが main で行う)`)
}

/** どの深さでも除くフォルダー(依存・生成物)と、根の直下だけ除くフォルダー(test/ の下の同じ名前はテストとして走りうるので見る) */
const SKIP_ANY = new Set(['node_modules', 'dist', '.wrangler'])
const SKIP_ROOT = new Set(['test-results', 'playwright-report'])
/** 生成したファイル(wrangler types が `eslint-disable` を書く) */
const GENERATED = new Set(['worker-configuration.d.ts'])
const files = readdirSync(root, { recursive: true })
  .map(String)
  .filter((f) => {
    const parts = f.split(/[\\/]/)
    return !parts.some((p) => SKIP_ANY.has(p)) && !SKIP_ROOT.has(parts[0] ?? '')
  })
  .filter((f) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(f) && !GENERATED.has(f) && f !== join('scripts', 'check-escapes.mjs'))

for (const f of files) {
  readFileSync(join(root, f), 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const name of escapes(line)) found.push(`${f}:${i + 1} ${name}`)
    })
}
// テストを書いた行は一覧から消す(残すと、本物のテストを todo に戻せてしまう)。行の一部(API の分だけ など)を書いたテストは、
// 題の先頭に番号を置かず括弧の中に書く(一覧に残し、残りを書く線が題の先頭に番号を置く)
const testText = files
  .filter((f) => /\.(?:test|spec)\.[jt]sx?$/.test(f))
  .flatMap((f) => readFileSync(join(root, f), 'utf8').split('\n'))
  .filter((line) => !ALLOWED.test(line))
  .join('\n')
for (const r of pending) if (new RegExp(`['"\`]${r} `).test(testText)) found.push(`${PENDING_FILE}: ${r} はテストを書いた(一覧から消す)`)

if (found.length > 0) {
  console.error(`抜け道(${found.length} 件。todo と fixme はまだの行の一覧の番号だけ・lint と型とテストは外さない):\n${found.join('\n')}`)
  process.exitCode = 1
} else {
  console.log(`抜け道の検査: ${files.length} ファイルに 0 件(見本 ${SAMPLES.length} 個のとおり・まだの行 ${pending.size} 行)`)
}
