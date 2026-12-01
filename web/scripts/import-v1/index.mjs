// v1 の書き出し → 新しい方の取り込みファイル(データモデル §4・基盤 §3・§8)。切り替え(線 4C。docs/進め方.md §3)で走らせる。
//
// 走らせ方(web/ で):
//   npm run import:v1 -- <v1 の書き出しのフォルダー> <取り込ませる DO の名前(main-<番号>)> [--owner <v1 のユーザー名>=<メール>]...
//   - v1 の書き出しのフォルダー = v1 の `manage.py chatpinet_export` が書いた 6 つの JSONL(modules・blocks・fields・tags・records・saved_searches)。
//     相対のパスは、コマンドを打ったフォルダーから読む(node で直に走らせたときは今のフォルダーから)
//   - 書く先は決まった置き場の `<DO の名前>.json`(IMPORT_DIR = 絶対のパスか、既定の ~/backups/chatpinet/imports = リポジトリに入れない。kakeibo の backup の置き場と同じ形)。
//     運用のバケットの `imports/<DO の名前>.json` に置くのは切り替えの手順。前からある同じ名前のファイルは新しいファイルに置き換える(リンクならリンクを置き換え、先は書かない)
//   - 値が新しい方の検査に通らなければ、一覧を出してファイルを書かずに終わる(終了の番号 1)。直し方を決めて、v1 を直してから書き出し直す
//   - --owner = 保存条件の持ち主(v1 のユーザー名)を新しい方のメール(Access でログインするメール・小文字)に対応させる。保存条件の持ち主の全員に要る(無ければ一覧に出して止める)。
//     メールは打つだけで、リポジトリに書かない(取り込みファイルの user の行に入る)
//   - 通れば、DO と同じ取り込みで手元の SQLite に入れて確かめてから書き、表ごとの行の数を出す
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

const { importFileFromV1, storeNumber, V1_FILES } = await load('scripts/import-v1/local.ts')
const USAGE = '使い方: npm run import:v1 -- <v1 の書き出しのフォルダー> <取り込ませる DO の名前(main-<番号>)> [--owner <v1 のユーザー名>=<メール>]...'
const args = process.argv.slice(2)
const positional = []
/** v1 のユーザー名 → メール(同じユーザー名を 2 度渡せば使い方を出して止める) */
const owners = Object.create(null)
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--owner') {
    positional.push(args[i])
    continue
  }
  const m = (args[++i] ?? '').match(/^([^=]+)=(.+)$/)
  if (!m || Object.hasOwn(owners, m[1])) {
    console.error(USAGE)
    process.exit(2)
  }
  owners[m[1]] = m[2]
}
const [dirArg, name] = positional
if (!dirArg || !name || positional.length > 2 || storeNumber(name) === null) {
  console.error(USAGE)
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

const files = Object.fromEntries(V1_FILES.map((f) => [f, readFileSync(join(dir, `${f}.jsonl`), 'utf8')]))
const now = new Date().toISOString()
const { converted, snapshot, counts } = await importFileFromV1(files, now, owners)

if (snapshot === null) {
  console.error(`新しい方の検査に通らない値が ${converted.issues.length} 件(取り込みファイルは書いていない):`)
  for (const i of converted.issues) console.error(`  ${i.at}\t${i.message}`)
  process.exitCode = 1
} else {
  // 家族の記録なので、持ち主だけが読める形で作る(umask 077 = 置き場は 0700・ファイルは 0600)。前からあるファイルは置き換える(同じ置き場の一時のファイルに書いてから rename =
  // 書いている間も前のファイルの権限で読ませない)。作る置き場は 0700。前からある置き場の権限は変えない(ほかの物が使う置き場を壊さない)
  mkdirSync(outDir, { recursive: true })
  const out = join(outDir, `${name}.json`)
  const tmp = join(outDir, `.${name}.json.${process.pid}.tmp`)
  try {
    writeFileSync(tmp, JSON.stringify(snapshot), { flag: 'wx' })
    renameSync(tmp, out)
  } finally {
    rmSync(tmp, { force: true }) // 書けなかったときに家族の記録の一時のファイルを残さない(誤りはそのまま投げる)
  }
  console.log(`取り込みファイルを書いた: ${out}(指紋 ${snapshot.head.fingerprint.slice(0, 12)})`)
  for (const [table, n] of Object.entries(counts)) console.log(`  ${table}\t${n} 行`)
}
