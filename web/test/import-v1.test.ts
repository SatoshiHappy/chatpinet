// v1 からの取り込み(データモデル §4。scripts/import-v1)。手で作った v1 の書き出しの見本 → 取り込みファイル → まっさらな DO に取り込ませ、
// 件数と関係(タグ・履歴と version・廃止と削除・選択肢)が合うことを、DO の API と表で確かめる。型紙は blank の DO の書き出し(スクリプトは手元の SQLite)
import { env } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import { convertV1, type V1Files } from '../scripts/import-v1/convert'
import { buildSnapshot } from '../scripts/import-v1/snapshot'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'
import { snapshotSchema, type Snapshot } from '../worker/db/store'
import { STORE_USER_HEADER } from '../worker/http/via'
import { storeStub } from '../worker/store'
import { queryIn } from './db'
import { blankImport, json, ORIGIN } from './helpers'

const T0 = '2026-08-30T00:00:00Z'
const T1 = '2026-09-01T12:34:56.789012+09:00'
const NOW = '2026-12-01T00:00:00.000Z'
/** v1 のユーザー名 → メール(スクリプトの --owner) */
const OWNERS = { someone: 'someone@example.com' }
const jsonl = (rows: object[]) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n'

/** v1 の書き出しの見本(作った値。backup.py の _export_* と同じキー) */
function sample(): Record<keyof V1Files, object[]> {
  const times = { created_at: T0, updated_at: T1 }
  return {
    modules: [
      { id: 3, name: 'books', label: '本', category: '趣味', sort_order: 1, archived_at: null, ...times },
      { id: 7, name: 'old_notes', label: '古いメモ', category: '', sort_order: 2, archived_at: T1, ...times },
    ],
    blocks: [
      { id: 4, module: 'books', name: '基本', sort_order: 1, ...times },
      { id: 5, module: 'old_notes', name: '基本', sort_order: 1, ...times },
    ],
    fields: [
      { id: 10, module: 'books', name: 'author', label: '著者', type: 'text', config: {}, block: '基本', sort_order: 1, list_order: 1, archived_at: null, ...times },
      { id: 11, module: 'books', name: 'pages', label: 'ページ数', type: 'integer', config: {}, block: '基本', sort_order: 2, list_order: null, archived_at: null, ...times },
      { id: 12, module: 'books', name: 'score', label: '評価', type: 'rating', config: {}, block: '基本', sort_order: 3, list_order: 2, archived_at: null, ...times },
      { id: 13, module: 'books', name: 'owned', label: '持っている', type: 'tristate', config: {}, block: '基本', sort_order: 4, list_order: null, archived_at: null, ...times },
      { id: 14, module: 'books', name: 'genre', label: 'ジャンル', type: 'enum', config: { choices: ['小説', '技術'] }, block: '基本', sort_order: 5, list_order: null, archived_at: null, ...times },
      { id: 15, module: 'books', name: 'memo_old', label: '旧メモ', type: 'text', config: {}, block: '基本', sort_order: 6, list_order: null, archived_at: T1, ...times },
      // 取り込む前の整理で新しい方の型に直したフィールド(§4)
      { id: 16, module: 'books', name: 'price', label: '価格', type: 'decimal', config: {}, block: '基本', sort_order: 7, list_order: null, archived_at: null, ...times },
      { id: 17, module: 'books', name: 'read_on', label: '読んだ日', type: 'date', config: {}, block: '基本', sort_order: 8, list_order: null, archived_at: null, ...times },
      { id: 20, module: 'old_notes', name: 'kind', label: '種類', type: 'enum', config: { choices: ['A'] }, block: '基本', sort_order: 1, list_order: null, archived_at: null, ...times },
    ],
    tags: [
      { id: 1, name: '名作', ...times },
      { id: 2, name: '再読', ...times },
      { id: 9, name: '未使用', ...times },
    ],
    records: [
      {
        id: 100,
        module: 'books',
        owner: 'someone',
        title: '本その一',
        body: '北欧の話',
        tags: ['再読', '名作'],
        values: { author: '著者 A', pages: 320, score: 5, owned: 'yes', genre: '小説', memo_old: '廃止したフィールドの値', price: 11.73, read_on: '2026-09-01' },
        notes: { score: '二回目の方が良い', pages: '' },
        version: 4,
        deleted_at: null,
        ...times,
      },
      // 今の選択肢に無い値(エッセイ)→ 廃止した選択肢の行。null の値は未記入
      { id: 105, module: 'books', owner: 'someone', title: '本その二', body: '', tags: [], values: { genre: 'エッセイ', pages: null }, notes: {}, version: 1, deleted_at: null, ...times },
      // 削除したレコード
      { id: 108, module: 'books', owner: 'someone', title: '消した本', body: '', tags: ['名作'], values: { genre: 'エッセイ' }, notes: {}, version: 2, deleted_at: T1, ...times },
      { id: 200, module: 'old_notes', owner: 'someone', title: 'メモ', body: '', tags: [], values: { kind: 'A' }, notes: {}, version: 1, deleted_at: null, ...times },
    ],
    saved_searches: [
      {
        id: 1,
        owner: 'someone',
        name: '名作',
        module: 'books',
        condition: {
          op: 'and',
          children: [
            { op: 'tag', value: '名作' },
            { op: 'eq', field: 'genre', value: '小説' },
            { op: 'gte', field: 'pages', value: 100 },
            { op: 'state', field: 'owned', states: ['yes', 'blank'] },
            { op: 'contains', field: 'title', value: '本' },
          ],
        },
        sort_field: 'pages',
        sort_direction: 'asc',
        show_on_home: true,
        home_count: 5,
        sort_order: 0,
        ...times,
      },
      // 横断(OR と否定)・home_count の上限
      {
        id: 2,
        owner: 'someone',
        name: '横断',
        module: null,
        condition: { op: 'or', children: [{ op: 'and', children: [{ op: 'text', value: '北欧' }] }, { op: 'and', children: [{ op: 'not_tag', value: '再読' }] }] },
        sort_field: 'title',
        sort_direction: 'desc',
        show_on_home: false,
        home_count: 50,
        sort_order: 1,
        ...times,
      },
      // 今の選択肢に無い値(漫画)→ 廃止した選択肢の行(レコードの値の後)
      { id: 4, owner: 'someone', name: '漫画以外', module: 'books', condition: { op: 'and', children: [{ op: 'ne', field: 'genre', value: '漫画' }] }, sort_field: 'updated_at', sort_direction: 'desc', show_on_home: false, home_count: 3, sort_order: 2, ...times },
    ],
  }
}
const filesOf = (s: Record<keyof V1Files, object[]>): V1Files =>
  Object.fromEntries(Object.entries(s).map(([k, rows]) => [k, jsonl(rows)])) as V1Files

/** 型紙: blank から生まれた DO の書き出し(移行を全部当てた空の表) */
async function template(name: string): Promise<Snapshot> {
  await env.OPS.put(`imports/${name}.json`, JSON.stringify(blankImport))
  await storeStub(env, name).exportNow()
  const obj = await env.OPS.get(`backups/${name}/latest.json`)
  if (!obj) throw new Error('latest.json が無い')
  return snapshotSchema.parse(await obj.json())
}

/** 取り込ませた DO の API を呼ぶ(Worker が確かめたメールを渡す道と同じヘッダー) */
async function call(name: string, path: string, init: RequestInit = {}, as = 'alice@example.com') {
  const headers = new Headers(init.headers)
  headers.set(STORE_USER_HEADER, as)
  headers.set(CONTRACT_VERSION_HEADER, CONTRACT_VERSION)
  headers.set('origin', ORIGIN)
  return storeStub(env, name).fetch(new Request(`${ORIGIN}${path}`, { ...init, headers }))
}

describe('v1 の書き出しを取り込む(データモデル §4)', () => {
  const STORE = 'main-71'
  let snap: Snapshot

  beforeAll(async () => {
    // レコードを id の逆の順に並べる(取り込みファイルは id の順に組む = ファイルの並びに頼らない)
    const s = sample()
    s.records.reverse()
    const converted = convertV1(filesOf(s), NOW, OWNERS)
    expect(converted.issues).toEqual([])
    snap = await buildSnapshot(await template('main-70'), converted.tables, NOW)
    await env.OPS.put(`imports/${STORE}.json`, JSON.stringify(snap))
    await storeStub(env, STORE).exportNow() // 起きると取り込む
  }, 60_000) // DO を 2 つ起こして書き出す(既定の 10 秒では、重いときに足りない)

  it('取り込みファイルは出どころ v1 で、DO が受けて、ファイルをどけた', async () => {
    expect(snap.head.source).toBe('v1')
    expect(await env.OPS.head(`imports/${STORE}.json`)).toBeNull()
    expect(await queryIn(STORE, "SELECT value FROM _chatpinet_meta WHERE key = 'source'")).toEqual([{ value: 'v1' }])
  })

  it('件数: 定義・タグ・レコード・履歴・保存条件', async () => {
    const count = async (table: string) => Number((await queryIn(STORE, `SELECT count(*) AS n FROM ${table}`))[0]?.n)
    expect({
      module: await count('module'),
      block: await count('block'),
      field: await count('field'),
      field_option: await count('field_option'),
      tag: await count('tag'),
      record: await count('record'),
      record_tag: await count('record_tag'),
      record_revision: await count('record_revision'),
      saved_search: await count('saved_search'),
    }).toEqual({ module: 2, block: 2, field: 9, field_option: 5, tag: 3, record: 4, record_tag: 3, record_revision: 4, saved_search: 3 })
  })

  it('モジュール・フィールド・選択肢: v1 の id を保ち、廃止を保ち、今の選択肢に無い値は廃止した選択肢になる', async () => {
    const res = await call(STORE, '/api/modules')
    expect(res.status).toBe(200)
    const { modules } = await res.json<{ modules: { id: number; name: string; archived: boolean; fields: { id: number; name: string; type: string; config: object; archived: boolean; blockId: number | null; options: { id: number; label: string; archived: boolean; sortOrder: number }[] }[] }[] }>()
    expect(modules.map((m) => [m.id, m.name, m.archived])).toEqual([
      [3, 'books', false],
      [7, 'old_notes', true],
    ])
    const books = modules.find((m) => m.id === 3)
    expect(books?.fields.map((f) => [f.id, f.name, f.type, f.archived, f.blockId])).toEqual([
      [10, 'author', 'text', false, 4],
      [11, 'pages', 'integer', false, 4],
      [12, 'score', 'rating', false, 4],
      [13, 'owned', 'tristate', false, 4],
      [14, 'genre', 'enum', false, 4],
      [15, 'memo_old', 'text', true, 4],
      [16, 'price', 'decimal', false, 4],
      [17, 'read_on', 'date', false, 4],
    ])
    const genre = books?.fields.find((f) => f.name === 'genre')
    expect(genre?.config).toEqual({ multiple: false })
    expect(genre?.options.map((o) => [o.id, o.label, o.archived, o.sortOrder])).toEqual([
      [1, '小説', false, 1],
      [2, '技術', false, 2],
      [3, 'エッセイ', true, 3],
      [4, '漫画', true, 4],
    ])
  })

  it('保存条件: 持ち主のメールのユーザーに付き、名前は id に直り(enum は選択肢・タグは id・並びはフィールドの id)、そのまま探せる', async () => {
    const res = await call(STORE, '/api/saved-searches', {}, 'someone@example.com')
    expect(res.status).toBe(200)
    const { savedSearches } = await res.json<{ savedSearches: { id: number; name: string; moduleId: number | null; condition: { op: string; children: unknown[] }; sortField: string | null; sortDirection: string; showOnHome: boolean; homeCount: number; sortOrder: number }[] }>()
    expect(savedSearches).toEqual([
      {
        id: 1,
        name: '名作',
        moduleId: 3,
        condition: {
          op: 'and',
          children: [
            { op: 'tag', tagId: 1 },
            { op: 'eq', field: 14, value: 1 },
            { op: 'gte', field: 11, value: 100 },
            { op: 'state', field: 13, states: ['yes', 'blank'] },
            { op: 'contains', field: 'title', value: '本' },
          ],
        },
        sortField: '11',
        sortDirection: 'asc',
        showOnHome: true,
        homeCount: 5,
        sortOrder: 0,
      },
      {
        id: 2,
        name: '横断',
        moduleId: null,
        condition: { op: 'or', children: [{ op: 'and', children: [{ op: 'text', value: '北欧' }] }, { op: 'and', children: [{ op: 'not_tag', tagId: 2 }] }] },
        sortField: 'title',
        sortDirection: 'desc',
        showOnHome: false,
        homeCount: 50,
        sortOrder: 1,
      },
      { id: 4, name: '漫画以外', moduleId: 3, condition: { op: 'and', children: [{ op: 'ne', field: 14, value: 4 }] }, sortField: 'updated_at', sortDirection: 'desc', showOnHome: false, homeCount: 3, sortOrder: 2 },
    ])
    // 持ち主のユーザーは取り込みで作った 1 人(名前はメールの @ の前 = ログインで作るときと同じ)
    const { users } = await (await call(STORE, '/api/users', {}, 'someone@example.com')).json<{ users: { id: number; name: string }[] }>()
    expect(users.filter((u) => u.name === 'someone')).toEqual([expect.objectContaining({ id: 1, name: 'someone' })])
    // ほかの人には出ない(保存条件はユーザーごと)
    expect((await (await call(STORE, '/api/saved-searches')).json<{ savedSearches: unknown[] }>()).savedSearches).toEqual([])
    // 移した条件でそのまま探せる(テーブル CD を通る)
    const first = savedSearches[0]
    const q = await call(STORE, '/api/records/query', json('POST', { moduleId: first?.moduleId, condition: first?.condition, sortField: first?.sortField, sortDirection: first?.sortDirection }), 'someone@example.com')
    expect(q.status).toBe(200)
    expect((await q.json<{ records: { id: number }[] }>()).records.map((r) => r.id)).toEqual([100])
  })

  it('レコード: 値は id のキー・選択肢は id・補足・タグ。version 1 で、時刻は同じ時刻を UTC の形で', async () => {
    const res = await call(STORE, '/api/records/100')
    expect(res.status).toBe(200)
    const rec = await res.json<{ id: number; moduleId: number; title: string; body: string; vals: Record<string, unknown>; notes: Record<string, string>; tags: { id: number; name: string }[]; version: number; createdAt: string; updatedAt: string }>()
    const options = (await (await call(STORE, '/api/modules')).json<{ modules: { fields: { id: number; options: { id: number; label: string }[] }[] }[] }>()).modules
      .flatMap((m) => m.fields)
      .find((f) => f.id === 14)?.options
    const optionId = (label: string) => options?.find((o) => o.label === label)?.id
    const novel = optionId('小説')
    expect(novel).toBeDefined()
    expect(rec).toMatchObject({ id: 100, moduleId: 3, title: '本その一', body: '北欧の話', version: 1, createdAt: '2026-08-30T00:00:00.000Z', updatedAt: '2026-09-01T03:34:56.789Z' })
    expect(rec.vals).toEqual({ '10': '著者 A', '11': 320, '12': 5, '13': 'yes', '14': novel, '15': '廃止したフィールドの値', '16': 11.73, '17': '2026-09-01' })
    expect(rec.notes).toEqual({ '12': '二回目の方が良い' }) // 空の補足はキーを消す
    expect(rec.tags).toEqual([
      { id: 1, name: '名作' },
      { id: 2, name: '再読' },
    ])
    const essay = optionId('エッセイ')
    expect(essay).toBeDefined()
    const second = await (await call(STORE, '/api/records/105')).json<{ vals: Record<string, unknown> }>()
    expect(second.vals).toEqual({ '14': essay }) // null は未記入
  })

  it('削除したレコードは削除のまま(詳細は 404・一覧に出ない)。廃止したモジュールのレコードも移る', async () => {
    expect((await call(STORE, '/api/records/108')).status).toBe(404)
    expect(await queryIn(STORE, 'SELECT deleted_at FROM record WHERE id = 108')).toEqual([{ deleted_at: '2026-09-01T03:34:56.789Z' }])
    const list = await (await call(STORE, '/api/modules/3/records')).json<{ records: { id: number }[] }>()
    expect(list.records.map((r) => r.id).sort()).toEqual([100, 105])
    expect((await call(STORE, '/api/records/200')).status).toBe(200)
  })

  it('履歴: レコードごとに version 1・import・via import・人なしの 1 行で、中身はレコードと同じ', async () => {
    const rows = await queryIn(STORE, 'SELECT record_id, version, action, via, user_id, client, snapshot, created_at FROM record_revision ORDER BY record_id')
    expect(rows.map((r) => [r.record_id, r.version, r.action, r.via, r.user_id, r.client, r.created_at])).toEqual(
      [100, 105, 108, 200].map((id) => [id, 1, 'import', 'import', null, null, NOW]),
    )
    const first = JSON.parse(String(rows[0]?.snapshot)) as { title: string; tagIds: number[]; refs: unknown[]; notes: object }
    expect(first).toMatchObject({ title: '本その一', tagIds: [1, 2], refs: [], notes: { '12': '二回目の方が良い' } })
  })

  it('検索用の文字列を作り直した(横断の検索で見つかる)', async () => {
    const res = await call(STORE, `/api/search?q=${encodeURIComponent('北欧の話')}`)
    expect(res.status).toBe(200)
    expect((await res.json<{ records: { id: number }[] }>()).records.map((r) => r.id)).toEqual([100])
  })

  it('取り込んだ後も書ける: 直すと version 2、新しいレコードの id は v1 の最大の id の後', async () => {
    const put = await call(STORE, '/api/records/105', json('PUT', { title: '本その二', body: '', vals: {}, notes: {}, tags: [], refs: {}, baseVersion: 1 }))
    expect(await put.json()).toEqual({ id: 105, version: 2 })
    const post = await call(STORE, '/api/modules/3/records', json('POST', { title: '新しい本', vals: {} }))
    expect(((await post.json()) as { id: number }).id).toBe(201)
    // 番号の続き(sqlite_sequence)は表ごとに行の最大の id(消した番号を使い回さない = データモデル §2 の 1)
    expect(await queryIn(STORE, "SELECT name, seq FROM sqlite_sequence WHERE name IN ('module', 'block', 'field', 'field_option', 'tag', 'record_revision') ORDER BY name")).toEqual([
      { name: 'block', seq: 5 },
      { name: 'field', seq: 20 },
      { name: 'field_option', seq: 5 },
      { name: 'module', seq: 7 },
      { name: 'record_revision', seq: 6 },
      { name: 'tag', seq: 9 },
    ])
  })
})

describe('v1 の値が新しい方の検査に通らなければ、一覧を出して表を作らない(データモデル §4)', () => {
  it('通らない値を全部挙げる', () => {
    const s = sample()
    s.modules.push({ id: 8, name: 'Bad-Name', label: '', category: '', sort_order: 0, archived_at: null, created_at: T0, updated_at: T0 })
    s.tags.push({ id: 10, name: 'a,b', created_at: T0, updated_at: 'yesterday' })
    s.fields.push({ id: 30, module: 'books', name: 'link', label: '関連', type: 'relation', config: {}, block: '基本', sort_order: 9, list_order: null, archived_at: null, created_at: T0, updated_at: T0 })
    s.records.push(
      { id: 300, module: 'books', owner: 'x', title: ' 前後の空白 ', body: '', tags: ['無いタグ'], values: { score: 6, owned: 'maybe', genre: 3, nope: 1, price: '11.73倍', read_on: '2026-02-30' }, notes: { author: 'x'.repeat(2001) }, version: 1, deleted_at: null, created_at: T0, updated_at: T0 },
      { id: 301, module: 'nothing', owner: 'x', title: 't', body: '', tags: [], values: {}, notes: {}, version: 1, deleted_at: null, created_at: T0, updated_at: T0 },
    )
    const files = filesOf(s)
    files.blocks += '{ 壊れた JSON\n'
    const { issues } = convertV1(files, NOW, OWNERS)
    expect(issues.map((i) => i.at)).toEqual([
      'modules.jsonl:3', // 名前の形・空のラベル
      'blocks.jsonl:3', // JSON でない
      'fields.jsonl:10.type', // 移せない型(relation)
      'tags.jsonl:4.name',
      'tags.jsonl:4.updated_at',
      'records.jsonl:5', // 前後の空白のタイトル
      'records.jsonl:5.values.score',
      'records.jsonl:5.values.owned',
      'records.jsonl:5.values.genre', // enum の値は選択肢の文字だけ
      'records.jsonl:5.values.nope',
      'records.jsonl:5.values.price', // 小数は数だけ
      'records.jsonl:5.values.read_on', // 実在しない日
      'records.jsonl:5.notes.author',
      'records.jsonl:5.tags',
      'records.jsonl:6.module',
    ])
  })

  it('VL20・VL21 タグは 50 個まで(51 個で止める)', () => {
    const s = sample()
    const names = Array.from({ length: 51 }, (_, i) => `t${i}`)
    s.tags.push(...names.map((name, i) => ({ id: 1000 + i, name, created_at: T0, updated_at: T0 })))
    s.records.push({ id: 400, module: 'books', owner: 'x', title: 't', body: '', tags: names, values: {}, notes: {}, version: 1, deleted_at: null, created_at: T0, updated_at: T0 })
    expect(convertV1(filesOf(s), NOW, OWNERS).issues).toEqual([{ at: 'records.jsonl:5.tags', message: 'タグは 50 個まで(51 個)' }])
    const fifty = sample()
    fifty.tags.push(...names.slice(0, 50).map((name, i) => ({ id: 1000 + i, name, created_at: T0, updated_at: T0 })))
    fifty.records.push({ id: 400, module: 'books', owner: 'x', title: 't', body: '', tags: names.slice(0, 50), values: {}, notes: {}, version: 1, deleted_at: null, created_at: T0, updated_at: T0 })
    expect(convertV1(filesOf(fifty), NOW, OWNERS).issues).toEqual([])
  })

  it('保存条件: 日付の葉・home_count 51 以上・持ち主のメールが無い・無いタグとフィールド・横断のフィールド・テーブル CD に通らない条件と並びは止める', () => {
    const s = sample()
    const base = { owner: 'someone', module: 'books', sort_field: 'updated_at', sort_direction: 'desc', show_on_home: false, home_count: 5, sort_order: 9, created_at: T0, updated_at: T0 }
    const leaf = (l: object) => ({ op: 'and', children: [l] })
    s.saved_searches.push(
      { ...base, id: 10, name: '日付', condition: leaf({ op: 'gte', field: 'created_at', value: '2026-01-01T00:00:00Z' }) },
      { ...base, id: 11, name: '多い', condition: leaf({ op: 'text', value: 'a' }), home_count: 51 },
      { ...base, id: 12, name: '持ち主', owner: 'stranger', condition: leaf({ op: 'text', value: 'a' }) },
      { ...base, id: 13, name: 'タグ', condition: leaf({ op: 'tag', value: '無いタグ' }) },
      { ...base, id: 14, name: 'フィールド', condition: leaf({ op: 'eq', field: 'nope', value: 'a' }) },
      { ...base, id: 15, name: '横断', module: null, condition: leaf({ op: 'eq', field: 'author', value: 'a' }) },
      { ...base, id: 16, name: '演算子', condition: leaf({ op: 'contains', field: 'pages', value: '1' }) },
      { ...base, id: 17, name: '並び', condition: leaf({ op: 'text', value: 'a' }), sort_field: 'owned' },
      { ...base, id: 18, name: '選択肢を含む', condition: leaf({ op: 'contains', field: 'genre', value: '無い選択肢' }) },
    )
    expect(convertV1(filesOf(s), NOW, OWNERS).issues.map((i) => i.at)).toEqual([
      'saved_searches.jsonl:4.condition.children.0', // 日付の葉
      'saved_searches.jsonl:5', // home_count 51(契約の形)
      'saved_searches.jsonl:6.owner',
      'saved_searches.jsonl:7.condition.children.0',
      'saved_searches.jsonl:8.condition.children.0.field',
      'saved_searches.jsonl:9.condition.children.0.field',
      'saved_searches.jsonl:10.condition.children.0.op', // op_not_allowed(テーブル CD)
      'saved_searches.jsonl:11.sortField', // 並べられない対象(テーブル CD)
      'saved_searches.jsonl:12.condition.children.0.op', // enum の含むは選択肢に直さず op_not_allowed(テーブル CD)
    ])
  })

  it('保存条件: 別の持ち主を同じメールにして名前が重なれば止める(SS3)', () => {
    const s = sample()
    s.saved_searches.push({ id: 20, owner: 'other', name: '名作', module: null, condition: { op: 'and', children: [] }, sort_field: 'updated_at', sort_direction: 'desc', show_on_home: false, home_count: 5, sort_order: 0, created_at: T0, updated_at: T0 })
    expect(convertV1(filesOf(s), NOW, { ...OWNERS, other: 'someone@example.com' }).issues).toEqual([
      { at: 'saved_searches.jsonl:4.name', message: 'someone@example.com の保存条件に同じ名前 名作 がある(--owner で同じメールにした持ち主どうしで重なる)' },
    ])
    expect(convertV1(filesOf(s), NOW, { ...OWNERS, other: 'other@example.com' }).issues).toEqual([])
  })

  it('保存条件: 持ち主のメールは小文字のメールの形', () => {
    expect(convertV1(filesOf(sample()), NOW, { someone: 'Someone@Example.com' }).issues.map((i) => i.at)).toEqual(['saved_searches.jsonl:1.owner', 'saved_searches.jsonl:2.owner', 'saved_searches.jsonl:3.owner'])
  })
})
