// 変えた行(convert.ts)を取り込みファイル(基盤 §8 の Snapshot。出どころ v1)に組む。DB に触れない純粋な関数。
// 表の定義と列の並びは「型紙」= 移行を全部当てた空の DB の書き出しから取る(スクリプトは手元の SQLite で作り = local.ts、結合テストは blank の DO の書き出し)。
// 表の文を自分で書かないので、移行が表を変えれば型紙も変わり、列が合わなければここで投げる
import { CONTRACT_VERSION } from '../../shared/contract-version'
import { fingerprintOf, snapshotSchema, type Snapshot } from '../../worker/db/store'
import type { TableRows } from './convert'

export async function buildSnapshot(template: Snapshot, rows: TableRows, exportedAt: string): Promise<Snapshot> {
  const known = new Set(template.tables.map((t) => t.name))
  for (const name of Object.keys(rows)) if (!known.has(name)) throw new Error(`型紙に無い表: ${name}`)
  const tables = template.tables.map((t) => {
    if (t.rows.length > 0) throw new Error(`型紙の表 ${t.name} に行がある(空の DB の書き出しを渡す)`)
    // id を持つ表は id の順に並べる(取り込みは rowid の順に読み戻して照らす = importSnapshot。v1 のファイルの並びに頼らない)
    const list = [...(rows[t.name] ?? [])].sort((a, b) => (typeof a.id === 'number' && typeof b.id === 'number' ? a.id - b.id : 0))
    return {
      name: t.name,
      columns: t.columns,
      rows: list.map((row) => {
        const extra = Object.keys(row).filter((c) => !t.columns.includes(c))
        const missing = t.columns.filter((c) => !(c in row))
        if (extra.length > 0 || missing.length > 0) throw new Error(`表 ${t.name} の列が型紙と合わない(余る: ${extra.join(', ') || '無し'} / 足りない: ${missing.join(', ') || '無し'})`)
        return t.columns.map((c) => row[c] ?? null)
      }),
    }
  })
  // id を持つ表(どれも AUTOINCREMENT = データモデル §2 の 1)は、行の最大の id を sqlite_sequence に置く(v1 の id を保つ = §4)
  const sqliteSequence: [string, number][] = tables
    .filter((t) => t.columns.includes('id') && t.rows.length > 0)
    .map((t) => {
      const i = t.columns.indexOf('id')
      return [t.name, t.rows.reduce((max, r) => Math.max(max, Number(r[i])), 0)]
    })
  const body = { schema: template.schema, tables, migrations: template.head.migrations, sqliteSequence }
  const snap: Snapshot = {
    head: { format: 1, migrations: body.migrations, sqliteSequence, source: 'v1', codeVersion: CONTRACT_VERSION, exportedAt, fingerprint: await fingerprintOf(body) },
    schema: body.schema,
    tables,
  }
  return snapshotSchema.parse(snap)
}
