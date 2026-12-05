// テーブルを直に読む部品(API で確かめられない値 = 履歴の行・検索用のテーブルだけに使う。準備は API で行う)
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

/** 文の実行の計画(EXPLAIN QUERY PLAN の detail を「 | 」でつなぐ)。束ねる値は ?1 = first、ほかは null */
export async function queryPlan(sql: string, first: number | null): Promise<string> {
  return runInDurableObject(await awake(), (_i, state) => {
    const numbered = [...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1]))
    const count = numbered.length > 0 ? Math.max(...numbered) : (sql.match(/\?/g) ?? []).length
    const binds = Array.from({ length: count }, (_, i) => (i === 0 ? first : null))
    return state.storage.sql
      .exec<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, ...binds)
      .toArray()
      .map((r) => r.detail)
      .join(' | ')
  })
}
