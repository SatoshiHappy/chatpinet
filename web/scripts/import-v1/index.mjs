// v1 の書き出し → 新しい方の取り込みファイル(データモデル §4・基盤 §3・§8)。切り替え(線 4C。docs/進め方.md §3)で走らせる。
//
// 走らせ方(web/ で):
//   npm run import:v1 -- <v1 の書き出しのフォルダー> <書く取り込みファイル(例: ~/chatpinet-import/main-2.json)>
//   - 相対のパスは、コマンドを打ったフォルダーから読む(node で直に走らせたときは今のフォルダーから)
//   - v1 の書き出しのフォルダー = v1 の `manage.py chatpinet_export` が書いた 6 つの JSONL(modules・blocks・fields・tags・records・saved_searches)
//   - 書く先は、git のリポジトリの外に置く(家族の記録なので公開のリポジトリに入れない。中を指せば書かずに止める)。運用のバケットの `imports/<DO の名前>.json` に置くのは切り替えの手順
//   - 値が新しい方の検査に通らなければ、一覧を出してファイルを書かずに終わる(終了の番号 1)。直し方を決めて、v1 を直してから書き出し直す
//   - 通れば、DO と同じ取り込みで手元の SQLite に入れて確かめてから書き、表ごとの行の数を出す。保存条件はまだ移さない(件数だけ出す = 引き継ぎ_4A)
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

const root = fileURLToPath(new URL('../..', import.meta.url))
// npm run は web/ で走らせるので、npm から走らせたときは打ったフォルダー(INIT_CWD)から読む(node で直に走らせたら今のフォルダー)
const cwd = process.env.npm_lifecycle_event && process.env.INIT_CWD ? process.env.INIT_CWD : process.cwd()
const [dirArg, outArg] = process.argv.slice(2)
if (!dirArg || !outArg) {
  console.error('使い方: npm run import:v1 -- <v1 の書き出しのフォルダー> <書く取り込みファイル(git のワークツリーの外)>')
  process.exit(2)
}
const dir = resolve(cwd, dirArg)
const out = resolve(cwd, outArg)
if (!existsSync(dirname(out))) {
  console.error(`書く先のフォルダーが無い: ${dirname(out)}`)
  process.exit(2)
}
// 書く先が git のリポジトリの外だと git が言い切ったときだけ書く(家族の記録を公開のリポジトリに置かない)。判定は git に任せ、フォルダーのリンクは先をたどってから聞く。
// 書く先そのものがリンク(先が無いものを含む)・git が無い・ほかの誤り(持ち主の疑い・.git の中など)は書かずに止める(分からないときは書かない側に倒す)
const target = join(realpathSync(dirname(out)), basename(out))
if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
  console.error(`書く先(${target})がシンボリックリンク。リンクの先には書かないので、ファイルのパスを指す`)
  process.exit(2)
}
const git = spawnSync('git', ['-C', dirname(target), 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } })
if (git.error || git.status !== 128 || !/not a git repository/.test(git.stderr)) {
  const why = git.error ? `git を走らせられない: ${git.error.message}` : git.status === 0 ? 'git のリポジトリの中' : `git の判定が誤りで終わった: ${git.stderr.trim()}`
  console.error(`書く先(${target})に書かない: ${why}。家族の記録をリポジトリに置かないため、git のリポジトリの外を指す`)
  process.exit(2)
}

/** web/ からのパスの TS を読む(Worker のファイルの import.meta.glob をそのまま通す。設定のファイルは読まない = Cloudflare の部品を通さない) */
const load = async (path) => (await runnerImport(join(root, path), { configFile: false, root, logLevel: 'error' })).module

const { V1_FILES } = await load('scripts/import-v1/convert.ts')
const { importFileFromV1 } = await load('scripts/import-v1/local.ts')

const files = Object.fromEntries(V1_FILES.map((name) => [name, readFileSync(join(dir, `${name}.jsonl`), 'utf8')]))
const now = new Date().toISOString()
const { converted, snapshot, counts } = await importFileFromV1(files, now)

if (snapshot === null) {
  console.error(`新しい方の検査に通らない値が ${converted.issues.length} 件(取り込みファイルは書いていない):`)
  for (const i of converted.issues) console.error(`  ${i.at}\t${i.message}`)
  process.exitCode = 1
} else {
  writeFileSync(target, JSON.stringify(snapshot))
  console.log(`取り込みファイルを書いた: ${target}(指紋 ${snapshot.head.fingerprint.slice(0, 12)})`)
  for (const [name, n] of Object.entries(counts)) console.log(`  ${name}\t${n} 行`)
  console.log(`  (移していない)保存条件\t${converted.savedSearches} 件`)
}
