// 手元の SQLite(node:sqlite)の上で、DO と同じ器の関数(worker/db/store.ts)を流す。型紙(移行を全部当てた空の DB の書き出し)を作り、
// 組んだ取り込みファイルを DO と同じ取り込み(importSnapshot。残りの移行と外部キーの確かめを含む)で手元に入れて、本番の DO が受けることを置く前に確かめる。
// kakeibo の web/scripts/lib/local-store.ts の inTx を元にした。.mjs からは Vite の runnerImport で読む(import.meta.glob をそのまま通すため)
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS } from '../../worker/db/migration-files'
import { checkBind, isThenable, type SqlRow, type SqlValue, type TxDb } from '../../worker/db/run'
import { importSnapshot, readSnapshot, type Snapshot } from '../../worker/db/store'
import { isPrefix } from '../../worker/domain/store'
import { convertV1, type Converted, type Owners, type V1Files } from './convert'
import { buildSnapshot } from './snapshot'

// スクリプト(index.mjs)は、このファイルだけを読む(Vite の runnerImport を 1 回にする)
export { V1_FILES } from './convert'
export { storeNumber } from '../../worker/domain/store'

/** 注釈・空白・; を除いた文字(空なら文が無い) */
const withoutComments = (sql: string) => sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|[\s;]/g, '')

/**
 * 1 つのトランザクションで器の関数を流す(DO の tx = worker/db/run.ts と同じ約束: 投げたら全部戻す・callback は同期・
 * ハンドルは callback の外で使えない・束ねられるのは文字・有限の数・null だけ・複数の文は束ねる値を持てず、全部の文を流して行を返さない)
 */
function inTx<T>(sqlite: DatabaseSync, fn: (db: TxDb) => T): T {
  let open = true
  const guard = () => {
    if (!open) throw new Error('inTx: ハンドルを callback の外で使った')
  }
  const db: TxDb = {
    query(sql: string, ...binds: SqlValue[]): SqlRow[] {
      guard()
      binds.forEach(checkBind)
      if (withoutComments(sql) === '') return [] // 注釈だけの文は何もしない(node:sqlite は文を作らない)
      const stmt = sqlite.prepare(sql)
      // prepare は最初の文だけを作る。後ろに文が残る(移行のファイル・器の表を作る文)なら、DO の exec と同じに全部を流す
      if (withoutComments(sql.slice(sql.indexOf(stmt.sourceSQL) + stmt.sourceSQL.length)) !== '') {
        if (binds.length > 0) throw new Error('inTx: 複数の文は束ねる値を持てない')
        sqlite.exec(sql)
        return []
      }
      if (stmt.columns().length === 0) {
        stmt.run(...binds)
        return []
      }
      return stmt.all(...binds) as SqlRow[]
    },
    changes() {
      guard()
      return Number((sqlite.prepare('SELECT changes() AS n').get() as { n: number }).n)
    },
    lastRowId() {
      guard()
      return Number((sqlite.prepare('SELECT last_insert_rowid() AS n').get() as { n: number }).n)
    },
  }
  sqlite.exec('BEGIN')
  try {
    const out = fn(db)
    if (isThenable(out)) throw new Error('inTx: callback が Promise を返した(同期で書く)')
    sqlite.exec('COMMIT')
    return out
  } catch (e) {
    if (sqlite.isTransaction) sqlite.exec('ROLLBACK') // SQLite が自分で戻した後は流さない(元の誤りを隠さない)
    throw e
  } finally {
    open = false
  }
}

/** 行の無い取り込みファイル(まっさらな DO が新しく始めるときと同じ) */
const blank: Snapshot = {
  head: { format: 1, migrations: [], sqliteSequence: [], source: 'blank', codeVersion: 'import-v1', exportedAt: '', fingerprint: '' },
  schema: [],
  tables: [],
}

/** 型紙: blank から DO と同じに生まれさせ(移行を全部当てる)、書き出しと同じ読み方で読む */
export function localTemplate(now: string): Snapshot {
  const sqlite = new DatabaseSync(':memory:')
  try {
    inTx(sqlite, (db) => importSnapshot(db, blank, MIGRATIONS, now))
    const body = inTx(sqlite, (db) => readSnapshot(db))
    return { head: { ...blank.head, source: 'export', migrations: body.migrations, sqliteSequence: body.sqliteSequence }, schema: body.schema, tables: body.tables }
  } finally {
    sqlite.close()
  }
}

/** 取り込みファイルを、DO が起きるときと同じに手元の SQLite へ取り込み(投げれば本番の DO も断る)、表ごとの行の数を返す */
export function checkLocally(snap: Snapshot, now: string): Record<string, number> {
  const code = MIGRATIONS.map((m) => m.name)
  if (!isPrefix(snap.head.migrations, code)) throw new Error('migrations_not_prefix')
  const sqlite = new DatabaseSync(':memory:')
  try {
    inTx(sqlite, (db) => importSnapshot(db, snap, MIGRATIONS.slice(snap.head.migrations.length), now))
    return Object.fromEntries(inTx(sqlite, (db) => readSnapshot(db)).tables.map((t) => [t.name, t.rows.length]))
  } finally {
    sqlite.close()
  }
}

/** v1 の書き出し → 取り込みファイル。値が通らなければ snapshot は null(issues に一覧) */
export async function importFileFromV1(files: V1Files, now: string, owners: Owners = {}): Promise<{ converted: Converted; snapshot: Snapshot | null; counts: Record<string, number> }> {
  const converted = convertV1(files, now, owners)
  if (converted.issues.length > 0) return { converted, snapshot: null, counts: {} }
  const snapshot = await buildSnapshot(localTemplate(now), converted.tables, now)
  return { converted, snapshot, counts: checkLocally(snapshot, now) }
}
