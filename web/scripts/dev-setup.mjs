// 手元の開発の準備(npm run dev:setup): 今の DO を生まれさせる行の無い取り込みファイル(blank)を手元の運用のバケットに置く(基盤 §3)。
// 手元の DO が既にあれば、取り込みファイルは読まれない(手元の記録は残る。作り直すときは .wrangler/state/v3/do/ を消してから走らせる)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const name = readFileSync('worker/domain/store.ts', 'utf8').match(/export const CURRENT_STORE = '(main-\d+)'/)?.[1]
if (!name) throw new Error('worker/domain/store.ts の CURRENT_STORE を読めない')
const { unstable_readConfig } = await import('wrangler')
const bucket = unstable_readConfig({ config: './wrangler.jsonc' }).r2_buckets.find((b) => b.binding === 'OPS')?.bucket_name
if (!bucket) throw new Error('運用のバケット(OPS)が wrangler.jsonc に無い')
const blank = {
  head: { format: 1, migrations: [], sqliteSequence: [], source: 'blank', codeVersion: 'dev', exportedAt: new Date().toISOString(), fingerprint: '' },
  schema: [],
  tables: [],
}
const dir = mkdtempSync(join(tmpdir(), 'chatpinet-dev-'))
try {
  const file = join(dir, `${name}.json`)
  writeFileSync(file, JSON.stringify(blank))
  execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${bucket}/imports/${name}.json`, '--local', '--file', file, '--content-type', 'application/json'], { stdio: 'inherit' })
  console.log(`手元の運用のバケットに imports/${name}.json を置いた`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
