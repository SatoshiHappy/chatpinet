// v1 の書き出し → 新しい方の取り込みファイル(データモデル §4・基盤 §3・§8)。切り替え(線 4C。docs/進め方.md §3)で走らせる。
//
// 走らせ方(web/ で):
//   npm run import:v1 -- <v1 の書き出しのフォルダー> <取り込ませる DO の名前(main-<番号>)>
//   - v1 の書き出しのフォルダー = v1 の `manage.py chatpinet_export` が書いた 6 つの JSONL(modules・blocks・fields・tags・records・saved_searches)。
//     相対のパスは、コマンドを打ったフォルダーから読む(node で直に走らせたときは今のフォルダーから)
//   - 書く先は決まった置き場の `<DO の名前>.json`(IMPORT_DIR = 絶対のパスか、既定の ~/backups/chatpinet/imports = リポジトリに入れない。kakeibo の backup の置き場と同じ形)。
//     運用のバケットの `imports/<DO の名前>.json` に置くのは切り替えの手順。前からある同じ名前のファイルは新しいファイルに置き換える(リンクならリンクを置き換え、先は書かない)
//   - 値が新しい方の検査に通らなければ、一覧を出してファイルを書かずに終わる(終了の番号 1)。直し方を決めて、v1 を直してから書き出し直す
//   - 通れば、DO と同じ取り込みで手元の SQLite に入れて確かめてから書き、表ごとの行の数を出す。保存条件はまだ移さない(件数だけ出す = 引き継ぎ_4A)
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

// 家族の記録の取り込みファイルを、この機械のほかの利用者に読ませない(kakeibo の backup と同じ)
process.umask(0o077)

const root = fileURLToPath(new URL('../..', import.meta.url))
/** web/ からのパスの TS を読む(Worker のファイルの import.meta.glob をそのまま通す。設定のファイルは読まない = Cloudflare の部品を通さない) */
const load = async (path) => (await runnerImport(join(root, path), { configFile: false, root, logLevel: 'error' })).module

const { storeNumber } = await load('worker/domain/store.ts')
const [dirArg, name] = process.argv.slice(2)
if (!dirArg || !name || storeNumber(name) === null) {
  console.error('使い方: npm run import:v1 -- <v1 の書き出しのフォルダー> <取り込ませる DO の名前(main-<番号>)>')
  process.exit(2)
}
// npm run は web/ で走らせるので、npm から走らせたときは打ったフォルダー(INIT_CWD)から読む
const cwd = process.env.npm_lifecycle_event && process.env.INIT_CWD ? process.env.INIT_CWD : process.cwd()
const dir = resolve(cwd, dirArg)
// 置き場は絶対のパスだけ(相対のパスは npm run で web/ から読まれ、リポジトリの中に書きうる)。空は無いのと同じ
const outDir = process.env.IMPORT_DIR || join(homedir(), 'backups/chatpinet/imports')
if (!isAbsolute(outDir)) {
  console.error(`IMPORT_DIR は絶対のパスで指す(${outDir})`)
  process.exit(2)
}

const { V1_FILES } = await load('scripts/import-v1/convert.ts')
const { importFileFromV1 } = await load('scripts/import-v1/local.ts')

const files = Object.fromEntries(V1_FILES.map((f) => [f, readFileSync(join(dir, `${f}.jsonl`), 'utf8')]))
const now = new Date().toISOString()
const { converted, snapshot, counts } = await importFileFromV1(files, now)

if (snapshot === null) {
  console.error(`新しい方の検査に通らない値が ${converted.issues.length} 件(取り込みファイルは書いていない):`)
  for (const i of converted.issues) console.error(`  ${i.at}\t${i.message}`)
  process.exitCode = 1
} else {
  // 家族の記録なので、持ち主だけが読める形で作る(umask は上で 077)。前からあるファイルは置き換える(同じ置き場の一時のファイルに書いてから rename =
  // 書いている間も前のファイルの権限で読ませない)。作る置き場は 0700。前からある置き場の権限は変えない(ほかの物が使う置き場を壊さない)
  mkdirSync(outDir, { recursive: true, mode: 0o700 })
  const out = join(outDir, `${name}.json`)
  const tmp = join(outDir, `.${name}.json.${process.pid}.tmp`)
  try {
    writeFileSync(tmp, JSON.stringify(snapshot), { mode: 0o600, flag: 'wx' })
    renameSync(tmp, out)
  } finally {
    rmSync(tmp, { force: true }) // 書けなかったときに家族の記録の一時のファイルを残さない(誤りはそのまま投げる)
  }
  console.log(`取り込みファイルを書いた: ${out}(指紋 ${snapshot.head.fingerprint.slice(0, 12)})`)
  for (const [table, n] of Object.entries(counts)) console.log(`  ${table}\t${n} 行`)
  console.log(`  (移していない)保存条件\t${converted.savedSearches} 件`)
}
