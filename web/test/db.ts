// テーブルを直に読む部品(API で確かめられない値 = 履歴の行・検索用のテーブルだけに使う。準備は APIで行う。markDeleted は消す API が入るまでの代わり)
import { env, runInDurableObject } from 'cloudflare:test'
import { tx, type Db, type SqlRow } from '../worker/db/run'
import { CURRENT_STORE } from '../worker/domain/store'
import { storeStub } from '../worker/store'

/** DO を起こしてから stub を返す(起こすと取り込みと移行が当たる) */
async function awake(name: string = CURRENT_STORE) {
  const stub = storeStub(env, name)
  await stub.fetch('http://x/warmup').catch(() => undefined)
  return stub
}

export async function query(sql: string, ...binds: (string | number | null)[]): Promise<SqlRow[]> {
  await awake()
  return queryIn(CURRENT_STORE, sql, ...binds)
}

/** 名前の DO で文を流す(起こさない = まっさらのまま確かめられる) */
export function queryIn(name: string, sql: string, ...binds: (string | number | null)[]): Promise<SqlRow[]> {
  return runInDurableObject(storeStub(env, name), (_instance, state) => tx(state.storage, (db) => db.query(sql, ...binds)))
}

/** 今の DO のストレージで fn を呼ぶ(tx の包みのテスト) */
export async function withDb<T>(fn: (db: Db) => Promise<T> | T): Promise<T> {
  return runInDurableObject(await awake(), (_i, state) => fn({ kind: 'store', store: state.storage }))
}

/** 文を EXPLAIN でコンパイルさせ、誤りの文を返す(通れば null。文は流さない) */
export async function explainError(sql: string): Promise<string | null> {
  return runInDurableObject(await awake(), (_i, state) => {
    try {
      const n = (sql.match(/\?/g) ?? []).length
      const numbered = [...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1]))
      const count = numbered.length > 0 ? Math.max(...numbered) : n
      state.storage.sql.exec(`EXPLAIN ${sql}`, ...Array.from({ length: count }, () => null)).toArray()
      return null
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
  })
}

/**
 * 消した状態を作る(テーブル DL の DL4 と同じく deleted_at を入れ、version を 1 上げ、直前の内容で履歴 delete を足す)。
 * 消す API(線 1B)が main に入る前の代わり。入ったら API に替えてこれを消す。消した後の version を返す
 */
export async function markDeleted(recordId: number) {
  const now = '2026-12-01T00:00:00.000Z'
  await query('UPDATE record SET deleted_at = ?, version = version + 1, updated_at = ? WHERE id = ?', now, now, recordId)
  await query(
    "INSERT INTO record_revision (record_id, version, action, snapshot, user_id, via, client, created_at, updated_at) SELECT record_id, version + 1, 'delete', snapshot, user_id, via, client, ?, ? FROM record_revision WHERE record_id = ? ORDER BY version DESC LIMIT 1",
    now,
    now,
    recordId,
  )
  return Number((await query('SELECT version FROM record WHERE id = ?', recordId))[0]?.version)
}
