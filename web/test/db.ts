// テーブルを直に読む部品(API で確かめられない値 = 履歴の行・検索用のテーブルだけに使う。準備は APIで行う)
import { env, runInDurableObject } from 'cloudflare:test'
import { tx, type Db, type SqlRow } from '../worker/db/run'
import { CURRENT_STORE } from '../worker/domain/store'
import { storeStub } from '../worker/store'

export async function query(sql: string, ...binds: (string | number | null)[]): Promise<SqlRow[]> {
  const stub = storeStub(env, CURRENT_STORE)
  await stub.fetch('http://x/warmup').catch(() => undefined)
  return runInDurableObject(stub, (_instance, state) => tx(state.storage, (db) => db.query(sql, ...binds)))
}

/** 今の DO のストレージで fn を呼ぶ(tx の包みのテスト) */
export async function withDb<T>(fn: (db: Db) => Promise<T> | T): Promise<T> {
  const stub = storeStub(env, CURRENT_STORE)
  await stub.fetch('http://x/warmup').catch(() => undefined)
  return runInDurableObject(stub, (_i, state) => fn({ kind: 'store', store: state.storage }))
}

/** 文を EXPLAIN でコンパイルさせ、誤りの文を返す(通れば null。文は流さない) */
export async function explainError(sql: string): Promise<string | null> {
  const stub = storeStub(env, CURRENT_STORE)
  await stub.fetch('http://x/warmup').catch(() => undefined)
  return runInDurableObject(stub, (_i, state) => {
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
