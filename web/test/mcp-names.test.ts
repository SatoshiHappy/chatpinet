// テーブル MN・SR(MCP の名前を id に直す・search_records の引数。データモデル §2.14・§2.15・§2.17)
import { beforeEach, describe, expect, it } from 'vitest'
import { addField, addModule, deleteRecord, json, moduleDef, request, serveTestCerts } from './helpers'
import { ok, refused, where } from './mcp-helpers'

beforeEach(() => serveTestCerts())

type Created = { id: number; version: number }
type Found = { total: number; records: { id: number; title: string }[] }
const archive = async (path: string) => expect((await request(path, json('PATCH', { archived: true }))).status).toBe(200)
const names = (xs: unknown) => (xs as { name: string }[]).map((x) => x.name)

describe('テーブル MN', () => {
  it('MN1 無い・廃止のモジュール → unknown_module(有効なモジュールの一覧)', async () => {
    const { moduleId } = await addModule('mn1_gone')
    await archive(`/api/modules/${moduleId}`)
    for (const module of ['mn1_nothing', 'mn1_gone']) {
      for (const [tool, args] of [
        ['create_record', { module, title: 't' }],
        ['create_records', { module, requestId: 'mn1', records: [{ title: 't' }] }],
        ['search_records', { module }],
        ['create_saved_search', { name: 'mn1', module, condition: where() }],
      ] as const) {
        const r = await refused(tool, args)
        expect(r.error, tool).toBe('unknown_module')
        expect(names((r.detail as { modules: unknown }).modules)).not.toContain('mn1_gone')
      }
    }
  })

  it('MN2 定義を直すツールと list_deleted_records は廃止のモジュールを受け、無い名前は廃止を含む一覧で断る', async () => {
    const { moduleId } = await addModule('mn2_arch', ['area'])
    const rec = (await ok<Created>('create_record', { module: 'mn2_arch', title: 'けすmn2' })).id
    await deleteRecord(rec)
    await archive(`/api/modules/${moduleId}`)
    await ok('add_field', { module: 'mn2_arch', name: 'memo', label: 'メモ', type: 'text' })
    await ok('update_field', { module: 'mn2_arch', field: 'memo', label: 'メモ2' })
    await ok('add_field', { module: 'mn2_arch', name: 'kind', label: '種類', type: 'enum', options: ['a'] })
    await ok('add_option', { module: 'mn2_arch', field: 'kind', label: 'b' })
    await ok('update_option', { module: 'mn2_arch', field: 'kind', option: 'b', label: 'c' })
    expect((await ok<Found>('list_deleted_records', { module: 'mn2_arch' })).records.map((r) => r.id)).toEqual([rec])
    expect(await ok('update_module', { module: 'mn2_arch', archived: false })).toMatchObject({ module: { name: 'mn2_arch' } })
    await archive(`/api/modules/${moduleId}`)
    const r = await refused('update_module', { module: 'mn2_nothing', label: 'x' })
    expect(r.error).toBe('unknown_module')
    expect((r.detail as { modules: { name: string; archived?: boolean }[] }).modules.find((m) => m.name === 'mn2_arch')).toMatchObject({ archived: true })
    expect((await refused('list_deleted_records', { module: 'mn2_nothing' })).error).toBe('unknown_module')
  })

  it('MN3 無い・廃止のフィールド → unknown_field(有効なフィールドの一覧。値・補足・条件木・並びの全部をまとめる)', async () => {
    const { fieldIds } = await addModule('mn3', ['area', 'old'])
    await archive(`/api/fields/${fieldIds.old}`)
    const { id } = await ok<Created>('create_record', { module: 'mn3', title: 't' })
    const want = { error: 'unknown_field', detail: { unknown: ['price', 'old'], fields: [{ name: 'area' }] } }
    expect(await refused('create_record', { module: 'mn3', title: 't', values: { area: 'a', price: 1 }, notes: { old: 'x' } })).toMatchObject(want)
    expect(await refused('update_record', { id, baseVersion: 1, values: { price: 1, old: 'x' } })).toMatchObject(want)
    expect(await refused('search_records', { module: 'mn3', condition: where({ op: 'eq', field: 'price', value: 1 }), sortField: 'old' })).toMatchObject(want)
    // モジュールを指定しない検索のフィールドも断る(どのモジュールのフィールドか決まらない = CD2)
    expect(await refused('search_records', { condition: where({ op: 'eq', field: 'area', value: 'a' }) })).toMatchObject({ error: 'unknown_field', detail: { unknown: ['area'], fields: [] } })
  })

  it('MN4 定義を直すツールは廃止のフィールドを受け、無い名前は廃止を含む一覧で断る', async () => {
    const { fieldIds } = await addModule('mn4', ['old'])
    await archive(`/api/fields/${fieldIds.old}`)
    expect(await ok('update_field', { module: 'mn4', field: 'old', archived: false })).toMatchObject({ field: { name: 'old' } })
    await archive(`/api/fields/${fieldIds.old}`)
    expect(await refused('update_field', { module: 'mn4', field: 'nothing', label: 'x' })).toMatchObject({ error: 'unknown_field', detail: { unknown: ['nothing'], fields: [{ name: 'old', archived: true }] } })
    expect((await refused('add_option', { module: 'mn4', field: 'nothing', label: 'x' })).error).toBe('unknown_field')
  })

  it('MN5 無い・廃止の選択肢 → invalid_value(そのフィールドの有効なラベルの一覧)', async () => {
    const { moduleId } = await addModule('mn5')
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['a', 'b'] })
    await addField(moduleId, { name: 'feats', type: 'enum', config: { multiple: true }, options: ['x', 'y'] })
    const a = (await moduleDef(moduleId)).fields[0]?.options.find((o) => o.label === 'a')
    await archive(`/api/options/${a?.id}`)
    const want = { error: 'invalid_value', detail: { fields: [{ field: 'kind', type: 'enum', options: ['b'] }, { field: 'feats', type: 'enum', options: ['x', 'y'] }] } }
    expect(await refused('create_record', { module: 'mn5', title: 't', values: { kind: 'a', feats: ['x', 'z'] } })).toMatchObject(want)
    expect(await refused('create_record', { module: 'mn5', title: 't', values: { kind: 2, feats: 'x' } })).toMatchObject(want) // ラベルでない値も同じ
    expect(await refused('search_records', { module: 'mn5', condition: where({ op: 'eq', field: 'kind', value: 'c' }) })).toMatchObject({ error: 'invalid_value', detail: { fields: [{ field: 'kind' }] } })
  })

  it('MN6 update_option の無い選択肢 → unknown_option(廃止を含むラベルの一覧)', async () => {
    const { moduleId } = await addModule('mn6')
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['a', 'b'] })
    await ok('update_option', { module: 'mn6', field: 'kind', option: 'a', archived: true })
    expect(await refused('update_option', { module: 'mn6', field: 'kind', option: 'z', label: 'y' })).toMatchObject({
      error: 'unknown_option',
      detail: { field: 'kind', options: [{ label: 'a', archived: true }, { label: 'b' }] },
    })
  })

  it('MN7 無いブロック → 末尾に作る(後のフィールドの書き込みが断られてもブロックは残る)', async () => {
    const { moduleId } = await addModule('mn7', ['area'])
    expect(await ok('add_field', { module: 'mn7', name: 'memo', label: 'メモ', type: 'text', block: '新しい' })).toMatchObject({ field: { block: '新しい' } })
    expect(await ok('update_field', { module: 'mn7', field: 'area', block: '場所' })).toMatchObject({ field: { block: '場所' } })
    expect(await ok('update_field', { module: 'mn7', field: 'area', block: null })).toMatchObject({ field: { name: 'area' } })
    expect((await refused('add_field', { module: 'mn7', name: 'memo', label: 'x', type: 'text', block: '残る' })).error).toBe('duplicate_name')
    // 無いフィールドで断るときは作らない・前後の空白を除いて既にあるブロックを引く
    expect((await refused('update_field', { module: 'mn7', field: 'nothing', block: '作らない' })).error).toBe('unknown_field')
    expect(await ok('update_field', { module: 'mn7', field: 'memo', block: ' 場所 ' })).toMatchObject({ field: { block: '場所' } })
    const { modules } = await (await request('/api/modules')).json<{ modules: { id: number; blocks: { name: string }[] }[] }>()
    expect(modules.find((m) => m.id === moduleId)?.blocks.map((b) => b.name)).toEqual(['新しい', '場所', '残る'])
  })

  it('MN8 レコードを書くツールの無いタグ → 作る', async () => {
    await addModule('mn8')
    const { id } = await ok<Created>('create_record', { module: 'mn8', title: 't', tags: ['mn8_new'] })
    expect(await ok('get_record', { id })).toMatchObject({ tags: ['mn8_new'] })
    await ok('update_record', { id, baseVersion: 1, tags: ['mn8_new', 'mn8_new2'] })
    expect(await ok('get_record', { id })).toMatchObject({ tags: ['mn8_new', 'mn8_new2'] })
  })

  it('MN9 条件木の無いタグ → unknown_tag(名前は書くときと同じく前後の空白を除いて引く)', async () => {
    await addModule('mn9')
    const { id } = await ok<Created>('create_record', { module: 'mn9', title: 't', tags: [' mn9_tag '] })
    expect((await ok<Found>('search_records', { module: 'mn9', condition: where({ op: 'tag', value: ' mn9_tag ' }) })).records.map((r) => r.id)).toEqual([id])
    expect(await refused('search_records', { condition: where({ op: 'tag', value: 'mn9_nothing' }, { op: 'not_tag', value: 'mn9_nothing2' }) })).toMatchObject({
      error: 'unknown_tag',
      detail: { unknown: ['mn9_nothing', 'mn9_nothing2'] },
    })
    expect((await refused('create_saved_search', { name: 'mn9', condition: where({ op: 'tag', value: 'mn9_nothing' }) })).error).toBe('unknown_tag')
  })

  it('MN10 無い保存条件 → unknown_saved_search(自分の保存条件の名前の一覧。ほかの人のものは無い扱い)', async () => {
    await ok('create_saved_search', { name: 'mn10_mine', condition: where() })
    await ok('create_saved_search', { name: 'mn10_bob', condition: where() }, 'bob@example.com')
    for (const [tool, args] of [
      ['search_records', { savedSearch: 'mn10_bob' }],
      ['update_saved_search', { savedSearch: 'mn10_bob', name: 'x' }],
      ['delete_saved_search', { savedSearch: 'mn10_bob' }],
    ] as const) {
      const r = await refused(tool, args)
      expect(r.error, tool).toBe('unknown_saved_search')
      expect((r.detail as { savedSearches: string[] }).savedSearches).toContain('mn10_mine')
      expect((r.detail as { savedSearches: string[] }).savedSearches).not.toContain('mn10_bob')
    }
  })

  it('MN11 全部ある → id に直して API を呼び、API の断りは名前に直す。結果の優先順はモジュール → 保存条件 → フィールド → 選択肢 → タグ', async () => {
    const { moduleId } = await addModule('mn11', ['area'])
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['a'] })
    await addField(moduleId, { name: 'score', type: 'rating' })
    expect(await ok('create_record', { module: 'mn11', title: 't', values: { area: 'x', kind: 'a', score: 3 } })).toMatchObject({ version: 1 })
    // API の断り(型に合わない値)を名前で
    expect(await refused('create_record', { module: 'mn11', title: 't', values: { score: 'x' } })).toMatchObject({ error: 'invalid_value', detail: { fields: [{ field: 'score', type: 'rating' }] } })
    // 優先順
    expect((await refused('update_saved_search', { savedSearch: 'mn11_nothing', module: 'mn11_nothing' })).error).toBe('unknown_module')
    expect((await refused('create_record', { module: 'mn11', title: 't', values: { nothing: 1, kind: 'z' } })).error).toBe('unknown_field')
    const cond = where({ op: 'eq', field: 'kind', value: 'z' }, { op: 'tag', value: 'mn11_nothing' })
    expect((await refused('search_records', { module: 'mn11', condition: cond })).error).toBe('invalid_value')
    expect((await refused('search_records', { module: 'mn11', condition: { ...cond, children: [...cond.children, { op: 'eq', field: 'nothing', value: 1 }] } })).error).toBe('unknown_field')
  })
})

describe('テーブル SR', () => {
  /** モジュール(名前 = sr_mod + 行)とレコード 2 件 */
  async function setup(row: string) {
    const module = `sr_mod${row}`
    await addModule(module, ['area'])
    const a = (await ok<Created>('create_record', { module, title: `SR${row} あ`, values: { area: '上野' } })).id
    const b = (await ok<Created>('create_record', { module, title: `SR${row} い`, values: { area: '赤坂' } })).id
    return { a, b, module }
  }

  it('SR1 condition と savedSearch の両方 → invalid_arguments', async () => {
    for (const module of [undefined, 'sr_mod'])
      expect(await refused('search_records', { module, condition: where(), savedSearch: 'x' })).toMatchObject({ error: 'invalid_arguments', detail: { arguments: ['condition', 'savedSearch'] } })
  })

  it('SR2 savedSearch と module・並び → invalid_arguments', async () => {
    for (const extra of [{ module: 'sr_mod' }, { sortField: 'title' }, { sortDirection: 'asc' }])
      expect(await refused('search_records', { savedSearch: 'x', ...extra })).toMatchObject({ error: 'invalid_arguments', detail: { arguments: Object.keys(extra) } })
  })

  it('SR3 savedSearch だけ → 保存条件のモジュール・条件・並びで探す', async () => {
    const { a, b, module } = await setup('3')
    await ok('create_saved_search', { name: 'sr3', module, condition: where({ op: 'contains', field: 'title', value: 'SR3' }), sortField: 'title', sortDirection: 'asc' })
    const found = await ok<Found & { savedSearch: unknown }>('search_records', { savedSearch: 'sr3', limit: 1 })
    expect(found).toMatchObject({ savedSearch: { name: 'sr3', module }, total: 2 })
    expect(found.records.map((r) => r.id)).toEqual([a])
    expect((await ok<Found>('search_records', { savedSearch: 'sr3', offset: 1 })).records.map((r) => r.id)).toEqual([b])
  })

  it('SR4 condition だけ → その条件で探す(module を省くと横断・並びの既定は updated_at の降順)', async () => {
    const { a, b, module } = await setup('4')
    const cond = where({ op: 'contains', field: 'title', value: 'SR4' })
    expect((await ok<Found>('search_records', { condition: cond })).records.map((r) => r.id)).toEqual([b, a])
    expect((await ok<Found>('search_records', { module, condition: where({ op: 'eq', field: 'area', value: '上野' }) })).records.map((r) => r.id)).toEqual([a])
    expect((await ok<Found>('search_records', { module, condition: cond, sortField: 'area', sortDirection: 'asc' })).records.map((r) => r.id)).toEqual([a, b])
  })

  it('SR5 どちらも無い → 全件(module・並び・limit を渡せる)', async () => {
    const { a, b, module } = await setup('5')
    const all = await ok<Found>('search_records', { module, sortField: 'title', sortDirection: 'desc' })
    expect(all.total).toBe(2)
    expect(all.records.map((r) => r.id)).toEqual([b, a])
    expect((await ok<Found>('search_records', { limit: 1 })).records).toHaveLength(1)
  })
})

describe('行の形を MCP で書く(データモデル §2.24。名前で受けて id に直し、名前で返す)', () => {
  it('update_module の rowLayout・update_field の unit と shortLabel・update_option の color を書いて list_modules に出す。無い名前は unknown_field', async () => {
    const { moduleId } = await addModule('mn_row', ['memo'])
    await addField(moduleId, { name: 'lo', type: 'integer' })
    await addField(moduleId, { name: 'hi', type: 'integer' })
    await addField(moduleId, { name: 'listed', type: 'tristate', label: '上場企業' })
    await addField(moduleId, { name: 'axis', type: 'enum', config: { multiple: false }, options: ['A', 'B'] })
    const layout = { lines: [['axis'], [{ range: ['lo', 'hi'] }, 'listed']] }
    expect(await ok('update_module', { module: 'mn_row', rowLayout: layout })).toMatchObject({ module: { rowLayout: layout } })
    await ok('update_field', { module: 'mn_row', field: 'lo', unit: '万円' })
    await ok('update_field', { module: 'mn_row', field: 'listed', shortLabel: '上場' })
    // DF4: 使わない型への単位・短い名前は理由を添えて断り、新しいブロックを作らない
    expect(await refused('update_field', { module: 'mn_row', field: 'memo', unit: '円', block: 'mn_row_new_block' })).toMatchObject({ error: 'invalid_value', hint: expect.stringContaining('integer・decimal') })
    const { modules } = await (await request('/api/modules')).json<{ modules: { id: number; blocks: { name: string }[] }[] }>()
    expect(modules.find((m) => m.id === moduleId)?.blocks.map((b) => b.name)).not.toContain('mn_row_new_block')
    await ok('update_option', { module: 'mn_row', field: 'axis', option: 'A', color: 'blue' })
    const listed = (await ok<{ modules: { name: string; rowLayout?: unknown; fields: Record<string, unknown>[] }[] }>('list_modules', {})).modules.find((m) => m.name === 'mn_row')
    expect(listed?.rowLayout).toEqual(layout)
    expect(listed?.fields.find((f) => f.name === 'lo')).toMatchObject({ unit: '万円' })
    expect(listed?.fields.find((f) => f.name === 'listed')).toMatchObject({ shortLabel: '上場' })
    expect(listed?.fields.find((f) => f.name === 'axis')).toMatchObject({ optionColors: { A: 'blue' } })
    expect(await refused('update_module', { module: 'mn_row', rowLayout: { lines: [['nothing']] } })).toMatchObject({ error: 'unknown_field', detail: { unknown: ['nothing'] } })
    expect(await refused('update_module', { module: 'mn_row', rowLayout: { lines: [[{ range: ['lo', 'memo'] }]] } })).toMatchObject({ error: 'invalid_value', detail: { rowLayout: 'range_type' }, hint: expect.stringContaining('range_type') })
    // 行の形が指す廃止したフィールドは、名前・ラベル・型を別に返す
    await ok('update_field', { module: 'mn_row', field: 'hi', archived: true })
    const after = (await ok<{ modules: { name: string; rowLayoutArchivedFields?: unknown }[] }>('list_modules', {})).modules.find((m) => m.name === 'mn_row')
    expect(after?.rowLayoutArchivedFields).toEqual([{ name: 'hi', label: 'hi', description: '', type: 'integer', archived: true }])
    expect(await ok('update_module', { module: 'mn_row', rowLayout: null })).not.toHaveProperty('module.rowLayout')
  })
})
