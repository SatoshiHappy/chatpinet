// DO の器(基盤 §3 の移行と取り込み・§8 の書き出しと Cron)
import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { CRON, runCron } from '../worker/cron'
import { BACKUP_STALE_MS, CURRENT_STORE, isBackupStale, isDailyExportSlot, isPrefix, isWakeable, storeNumber } from '../worker/domain/store'
import { storeStub } from '../worker/store'
import { must } from '../shared/must'
import { addModule, blankImport, json, request, serveTestCerts } from './helpers'
import { queryIn } from './db'

beforeEach(() => serveTestCerts())

/** 今の DO より大きい番号の DO の名前(Cron が起こせる = isWakeable。切り替えで今の番号が替わっても使える)。テストごとに ahead を変え、別のテストの DO と名前を重ねない */
const laterStore = (ahead: number) => `main-${must(storeNumber(CURRENT_STORE), '今の DO の名前は main-<番号>') + ahead}`

const latestOf = async (name: string) => {
  const obj = await env.OPS.get(`backups/${name}/latest.json`)
  if (!obj) throw new Error(`latest.json が無い: ${name}`)
  return obj.json<{ head: { fingerprint: string; source: string }; tables: { name: string; rows: unknown[][] }[]; schema: { name: string }[] }>()
}
/** 起動が投げると呼び出しに誤りが返る。RPC の Promise は await で受ける(expect の rejects に渡すと受けきれない = kakeibo の実測) */
async function bootFails(name: string, message: string) {
  let error: unknown = null
  try {
    await storeStub(env, name).exportNow()
  } catch (e) {
    error = e
  }
  expect(error).toBeInstanceOf(Error)
  expect((error as Error).message).toContain(message)
}

describe('宣言(データの宛先なので固める)', () => {
  it('DO のクラス・束縛・移行の宣言と Cron の式', () => {
    expect(env.TEST_DECLARED.durable_objects).toEqual({ bindings: [{ name: 'STORE', class_name: 'ChatpinetStore' }], code_update_strategy: { mode: 'immediate' } })
    expect(env.TEST_DECLARED.migrations).toEqual([{ tag: 'v1', new_sqlite_classes: ['ChatpinetStore'] }])
    expect(env.TEST_DECLARED.crons).toEqual([CRON])
    expect(CURRENT_STORE).toBe('main-4')
  })
})

describe('名前と段取りの計算', () => {
  it('DO の名前は main-<番号>', () => {
    expect(storeNumber('main-1')).toBe(1)
    for (const bad of ['main-0', 'main-01', 'main', 'other-1', 'main-1/x']) expect(storeNumber(bad)).toBeNull()
  })
  it('Cron が起こすのは今の番号以上', () => {
    expect(isWakeable('main-1', 'main-2')).toBe(false)
    expect(isWakeable('main-2', 'main-2')).toBe(true)
    expect(isWakeable('main-3', 'main-2')).toBe(true)
    expect(isWakeable('x-3', 'main-2')).toBe(false)
  })
  it('当てた移行がコードの頭からの並びか(違えばコードの知らない移行がある)', () => {
    expect(isPrefix([], ['a', 'b'])).toBe(true)
    expect(isPrefix(['a'], ['a', 'b'])).toBe(true)
    expect(isPrefix(['a', 'c'], ['a', 'b'])).toBe(false)
    expect(isPrefix(['a', 'b', 'c'], ['a', 'b'])).toBe(false)
  })
  it('毎日の書き出しは UTC 18 時の 0〜9 分の回だけ(境目)', () => {
    expect(isDailyExportSlot(Date.parse('2026-11-30T17:59:59Z'))).toBe(false)
    expect(isDailyExportSlot(Date.parse('2026-11-30T18:00:00Z'))).toBe(true)
    expect(isDailyExportSlot(Date.parse('2026-11-30T18:09:59Z'))).toBe(true)
    expect(isDailyExportSlot(Date.parse('2026-11-30T18:10:00Z'))).toBe(false)
  })
  it('書き出しが 2 日より古ければ知らせる(ちょうど 2 日は古くない・書き出しが無ければ古い)', () => {
    const now = Date.parse('2026-11-30T00:00:00Z')
    expect(isBackupStale(new Date(now - BACKUP_STALE_MS).toISOString(), now)).toBe(false)
    expect(isBackupStale(new Date(now - BACKUP_STALE_MS - 1).toISOString(), now)).toBe(true)
    expect(isBackupStale(null, now)).toBe(true)
  })
})

describe('取り込み(まっさらな DO は取り込みファイルからだけ生まれる)', () => {
  it('ファイルが無ければ投げて何も作らない', async () => {
    await bootFails('main-90', 'import_missing')
    expect(await queryIn('main-90', "SELECT name FROM sqlite_master WHERE name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'")).toEqual([])
  })
  it('形が違えば投げて何も作らない', async () => {
    await env.OPS.put('imports/main-91.json', JSON.stringify({ head: { format: 2 } }))
    await bootFails('main-91', 'import_invalid')
    await env.OPS.put('imports/main-91.json', JSON.stringify({ ...blankImport, head: { ...blankImport.head, source: 'export', migrations: ['9999_unknown'] } }))
    await bootFails('main-91', 'migrations_not_prefix')
    await env.OPS.put('imports/main-91.json', JSON.stringify({ ...blankImport, schema: [{ type: 'table', name: 'x', sql: 'CREATE TABLE x (a)' }] }))
    await bootFails('main-91', 'import_invalid') // blank は頭だけ
    expect(await queryIn('main-91', "SELECT name FROM sqlite_master WHERE name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'")).toEqual([])
    await env.OPS.delete('imports/main-91.json')
  })
  it('blank なら移行を全部当て、書き出し、ファイルをどける', async () => {
    await env.OPS.put('imports/main-93.json', JSON.stringify(blankImport))
    const r = await storeStub(env, 'main-93').exportNow()
    expect(r.key).toMatch(/^backups\/main-93\//)
    expect(await env.OPS.head('imports/main-93.json')).toBeNull()
    const snap = await latestOf('main-93')
    expect(snap.tables.map((t) => t.name)).toContain('record')
    // 検索用の表は書き出さない
    expect(snap.schema.some((o) => o.name.startsWith('record_search'))).toBe(false)
  })
})

describe('書き出し → 次の番号の DO に取り込み(復元の試しの道)', () => {
  it('件数・指紋が同じで、検索用の文字列も作り直される(ビューとその履歴も入る)', async () => {
    const { moduleId, fieldIds } = await addModule('restore', ['area'])
    const created = await request(`/api/modules/${moduleId}/records`, json('POST', { title: 'サウナ北欧', body: '本文', vals: { [String(fieldIds.area)]: '上野' } }))
    const { id } = await created.json<{ id: number }>()
    await request(`/api/records/${id}`, json('PUT', { title: 'サウナ北欧 上野', body: '本文2', vals: {}, notes: {}, tags: [], refs: {}, baseVersion: 1 }))
    // ビュー(今の version の履歴への外部キーは tx の終わりに見るので、取り込みの表の並びに依らない = データモデル §1)
    const view = await (await request(`/api/modules/${moduleId}/views`, json('POST', { name: 'restore', intent: '', html: '<p>v</p>', uses: { area: fieldIds.area }, bridgeVersion: 1 }))).json<{ id: number }>()
    await request(`/api/views/${view.id}`, json('PUT', { name: 'restore', intent: '2', html: '<p>v</p>', uses: { area: fieldIds.area }, bridgeVersion: 1, archived: false, baseVersion: 1 }))
    const exported = await storeStub(env, CURRENT_STORE).exportNow()
    const snap = await latestOf(CURRENT_STORE)
    expect(snap.head.fingerprint).toBe(exported.fingerprint)

    const next = laterStore(2)
    await env.OPS.put(`imports/${next}.json`, JSON.stringify(snap))
    const again = await storeStub(env, next).exportNow()
    expect(again.fingerprint).toBe(exported.fingerprint)
    const counts = async (name: string) =>
      Object.fromEntries(
        await Promise.all(['user', 'module', 'field', 'record', 'record_revision', 'saved_view', 'saved_view_revision'].map(async (t) => [t, (await queryIn(name, `SELECT count(*) AS n FROM ${t}`))[0]?.n])),
      )
    expect(await counts(next)).toEqual(await counts(CURRENT_STORE))
    expect(await queryIn(next, `SELECT rowid FROM record_search WHERE record_search MATCH '"さうな北欧"'`)).toEqual([{ rowid: id }])
  })

  it('同じ中身なら履歴を足さない(latest.json だけ置き直す)', async () => {
    const a = await storeStub(env, CURRENT_STORE).exportNow()
    const b = await storeStub(env, CURRENT_STORE).exportNow()
    expect(b.key).toBe(a.key)
  })
})

describe('Cron(10 分おき)', () => {
  it('取り込みファイルのある DO を起こし、形の違う名前は飛ばす。毎日の回だけ今の DO を書き出す', async () => {
    const later = laterStore(1)
    await env.OPS.put(`imports/${later}.json`, JSON.stringify(blankImport))
    await env.OPS.put('imports/bad-name.json', JSON.stringify(blankImport))
    await runCron(env, Date.parse('2026-11-30T03:00:00Z'))
    expect(await env.OPS.head(`imports/${later}.json`)).toBeNull()
    expect(await env.OPS.head(`backups/${later}/latest.json`)).not.toBeNull()
    expect(await env.OPS.head('imports/bad-name.json')).not.toBeNull()
    await env.OPS.delete('imports/bad-name.json')

    await env.OPS.delete(`backups/${CURRENT_STORE}/latest.json`)
    await runCron(env, Date.parse('2026-11-30T03:00:00Z'))
    expect(await env.OPS.head(`backups/${CURRENT_STORE}/latest.json`)).toBeNull()
    await runCron(env, Date.parse('2026-11-30T18:00:00Z'))
    expect(await env.OPS.head(`backups/${CURRENT_STORE}/latest.json`)).not.toBeNull()
  })
})

describe('書き出しが止まったことに気づく道(GET /api/me の backupStale)', () => {
  it('書き出した後は false', async () => {
    await storeStub(env, CURRENT_STORE).exportNow()
    expect((await (await request('/api/me')).json<{ backupStale: boolean }>()).backupStale).toBe(false)
  })
})
