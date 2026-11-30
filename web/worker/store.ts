// SQLite の DO(基盤 §1・§3・§8。kakeibo の web/worker/household-store.ts を DO 1 つの形にした)。起きる時に取り込みと移行を当て、
// 検索用の文字列の版をそろえ、書き出しを運用のバケットに置く。
// ctx.storage に触れてよいのはこのファイルと db/run.ts の tx だけ、運用のバケット(env.OPS)はこのファイルと worker/cron.ts だけ(lint)
import { DurableObject } from 'cloudflare:workers'
import type { Hono } from 'hono'
import { CONTRACT_VERSION } from '../shared/contract-version'
import { nowIso } from '../shared/dates'
import { must } from '../shared/must'
import { buildApi } from './app'
import { storeEntry } from './auth'
import { LAST_EXPORT_AT } from './db/meta'
import { MIGRATIONS } from './db/migration-files'
import { tx, type StoreDb } from './db/run'
import { rebuildSearch, SEARCH_VERSION } from './db/search'
import {
  AFTER_IMPORT,
  afterImportPending,
  appliedMigrations,
  applyMigration,
  clearAfterImport,
  ensureInternal,
  fingerprintOf,
  importSnapshot,
  isBlank,
  metaValue,
  readSnapshot,
  setMeta,
  snapshotSchema,
  type Snapshot,
} from './db/store'
import { importRefusal, migrationPlan, storeNumber } from './domain/store'
import type { AppEnv, Bindings } from './types'

/** 書き出しの履歴を残す数(基盤 §8。最後の 1 つは消さない) */
const HISTORY_KEEP = 30
const SEARCH_VERSION_KEY = 'search_version'

const stampOf = (iso: string) => iso.replace(/[:.]/g, '-')

export type ExportResult = { key: string; fingerprint: string }

/** DO の stub を取る 1 つの関数(置き場所の希望を渡す。DO はできた後に動かない = 基盤 §3) */
export const storeStub = (env: Bindings, name: string) => env.STORE.getByName(name, { locationHint: 'apac-ne' })

// 公開するのは fetch・exportNow だけ(ほかは # = RPC で呼べない)
export class ChatpinetStore extends DurableObject<Bindings> {
  readonly #name: string
  readonly #db: StoreDb
  #booting: Promise<void> | null = null
  #exporting = false
  #apiApp: Hono<AppEnv> | undefined

  constructor(ctx: DurableObjectState, env: Bindings) {
    super(ctx, env)
    this.#name = must(ctx.id.name, 'DO は名前で取る(getByName)')
    if (storeNumber(this.#name) === null) throw new Error(`store_name_invalid: ${this.#name}`)
    this.#db = { kind: 'store', store: ctx.storage }
    // 起きたらすぐ取り込みと移行を当てる(終わるまでほかの要求を待たせる)。失敗は ready() を待つ呼び出しが受ける
    this.#ready().catch(() => undefined)
  }

  get #api() {
    return (this.#apiApp ??= buildApi(storeEntry(this.#db)))
  }

  /** Worker から渡される要求(テーブル EN の DO の側) */
  async fetch(request: Request): Promise<Response> {
    await this.#ready()
    return this.#api.fetch(request, this.env, this.ctx as unknown as ExecutionContext)
  }

  /** 書き出しを取って運用のバケットに置く(Cron と取り込みの試しが呼ぶ)。重なると latest.json が古い中身で上書きされうるので 1 つずつ */
  async exportNow(): Promise<ExportResult> {
    await this.#ready()
    return this.#writeExport()
  }

  /** 取り込みと移行を 1 回だけ当てる。失敗したら覚えず、次の呼び出しでやり直す(blockConcurrencyWhile の中で投げると DO ごと作り直され、誰も受けない) */
  #ready(): Promise<void> {
    this.#booting ??= this.#bootOnce().catch((e: unknown) => {
      this.#booting = null
      throw e
    })
    return this.#booting
  }

  async #bootOnce() {
    const outcome: { error?: unknown } = {}
    await this.ctx.blockConcurrencyWhile(async () => {
      try {
        await this.#boot()
      } catch (e) {
        outcome.error = e
      }
    })
    if ('error' in outcome) {
      console.error('store_boot_failed', this.#name, outcome.error instanceof Error ? outcome.error.message : 'unknown')
      throw outcome.error
    }
  }

  async #boot() {
    const state = tx(this.ctx.storage, (db) => ({ blank: isBlank(db), applied: appliedMigrations(db), afterImport: afterImportPending(db) }))
    const code = MIGRATIONS.map((m) => m.name)
    if (state.blank) {
      await this.#importFromFile(code)
    } else {
      tx(this.ctx.storage, (db) => ensureInternal(db))
      const plan = migrationPlan(state.applied, code)
      if (plan.kind === 'unknown') throw new Error('migration_unknown') // 前のコードを新しい表で動かさない
      // 取り込みは確定したが、その後の書き出し・どけるが済んでいない(前の起動が途中で失敗した)
      if (state.afterImport) await this.#finishImport()
      if (plan.pending.length > 0) {
        // 当てていない移行の前に 1 回書き出す(戻しの元)。1 ファイル = 1 tx
        await this.#writeExport()
        for (const name of plan.pending) {
          const m = must(
            MIGRATIONS.find((x) => x.name === name),
            '段取りはコードの移行から作る',
          )
          tx(this.ctx.storage, (db) => applyMigration(db, m, nowIso()))
        }
      }
    }
    // 検索用の文字列(派生の物)の版をそろえる。取り込みの後は印が無いので作り直す
    tx(this.ctx.storage, (db) => {
      if (metaValue(db, SEARCH_VERSION_KEY) === SEARCH_VERSION) return
      rebuildSearch(db)
      setMeta(db, SEARCH_VERSION_KEY, SEARCH_VERSION)
    })
  }

  /** まっさらな DO: 取り込みファイルからだけ生まれる(無い・形が違えば投げて何も作らない = 基盤 §3) */
  async #importFromFile(code: string[]) {
    const obj = await this.env.OPS.get(`imports/${this.#name}.json`)
    if (!obj) throw new Error('import_missing')
    // JSON の誤りの文はファイルの頭(記録)を含むので、捨てて理由の名前だけにする
    let json: unknown
    try {
      json = JSON.parse(await obj.text())
    } catch {
      throw new Error('import_invalid')
    }
    const parsed = snapshotSchema.safeParse(json)
    if (!parsed.success) throw new Error('import_invalid')
    const snap = parsed.data
    const refusal = importRefusal(snap.head.migrations, code)
    if (refusal) throw new Error(refusal)
    tx(this.ctx.storage, (db) => importSnapshot(db, snap, MIGRATIONS.slice(snap.head.migrations.length), nowIso()))
    await this.#finishImport()
  }

  /** 取り込みの後の書き出しと、取り込みファイルをどける(残ると、同じ名前がまっさらに戻ったときに古い記録が黙って戻る)。途中で失敗しても印が残り、次の起動がやり直す */
  async #finishImport() {
    await this.#writeExport()
    const importedAt = must(
      tx(this.ctx.storage, (db) => metaValue(db, AFTER_IMPORT)),
      '取り込みの tx が印を付けた',
    )
    const fileKey = `imports/${this.#name}.json`
    const obj = await this.env.OPS.get(fileKey)
    if (obj) {
      await this.env.OPS.put(`imports/done/${this.#name}-${stampOf(importedAt)}.json`, await obj.text())
      await this.env.OPS.delete(fileKey)
    }
    tx(this.ctx.storage, (db) => clearAfterImport(db))
  }

  /** 書き出し(基盤 §8)。指紋が前と同じなら履歴に置かず、前の履歴のキーを返す。latest.json は毎回置き直す */
  async #writeExport(): Promise<ExportResult> {
    if (this.#exporting) throw new Error('export_busy')
    this.#exporting = true
    try {
      const body = tx(this.ctx.storage, (db) => readSnapshot(db))
      const fingerprint = await fingerprintOf(body)
      const exportedAt = nowIso()
      const snap: Snapshot = {
        head: { format: 1, migrations: body.migrations, sqliteSequence: body.sqliteSequence, source: 'export', codeVersion: CONTRACT_VERSION, exportedAt, fingerprint },
        schema: body.schema,
        tables: body.tables,
      }
      const dir = `backups/${this.#name}/`
      const latestKey = `${dir}latest.json`
      const prev = await this.env.OPS.head(latestKey)
      const prevHistory = prev?.customMetadata?.history
      const same = prev?.customMetadata?.fingerprint === fingerprint && prevHistory !== undefined && prevHistory.startsWith(dir) && (await this.env.OPS.head(prevHistory)) !== null
      const historyKey = same ? prevHistory : `${dir}${stampOf(exportedAt)}-${fingerprint.slice(0, 12)}.json`
      const content = JSON.stringify(snap)
      if (!same) await this.env.OPS.put(historyKey, content)
      await this.env.OPS.put(latestKey, content, { customMetadata: { fingerprint, history: historyKey } })
      if (!same) await this.#prune(dir, latestKey)
      tx(this.ctx.storage, (db) => setMeta(db, LAST_EXPORT_AT, exportedAt))
      return { key: historyKey, fingerprint }
    } finally {
      this.#exporting = false
    }
  }

  async #prune(dir: string, latestKey: string) {
    const listed = await this.env.OPS.list({ prefix: dir })
    const history = listed.objects
      .map((o) => o.key)
      .filter((k) => k !== latestKey)
      .sort()
    const old = history.slice(0, Math.max(0, history.length - HISTORY_KEEP))
    if (old.length > 0) await this.env.OPS.delete(old)
  }
}
