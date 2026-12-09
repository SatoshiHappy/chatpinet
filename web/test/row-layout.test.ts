// テーブル LY(行の形を書く。データモデル §2.24)と、フィールドの単位・短い名前・選択肢の色を書く。準備は全部 API で行う
import { beforeEach, describe, expect, it } from 'vitest'
import { must } from '../shared/must'
import { addField, addModule, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

type Def = {
  id: number
  rowLayout: unknown
  fields: { id: number; unit: string | null; shortLabel: string | null; options: { id: number; label: string; color: string | null }[] }[]
}
const def = async (moduleId: number) => must((await (await request('/api/modules')).json<{ modules: Def[] }>()).modules.find((m) => m.id === moduleId), 'モジュールがある')
const patch = (path: string, body: unknown) => request(path, json('PATCH', body))
const errorOf = async (res: Response) => ({ status: res.status, error: (await res.json<{ error: string }>()).error })
/** 行の形の断りの理由(detail の rowLayout) */
const layoutRefusal = async (res: Response) => ({ status: res.status, ...(await res.json<{ error: string; detail?: unknown }>()) })
const setLayout = (moduleId: number, rowLayout: unknown) => patch(`/api/modules/${moduleId}`, { rowLayout })

/** 企業に似たモジュール: 評価・選択肢・三値・下限と上限の整数・テキスト・関連 */
async function company(name: string) {
  const { moduleId, fieldIds } = await addModule(name, ['memo'])
  const priority = await addField(moduleId, { name: 'priority', type: 'rating' })
  const axis = await addField(moduleId, { name: 'axis', type: 'enum', config: { multiple: false }, options: ['A', 'B'] })
  const listed = await addField(moduleId, { name: 'listed', type: 'tristate' })
  const lo = await addField(moduleId, { name: 'lo', type: 'integer' })
  const hi = await addField(moduleId, { name: 'hi', type: 'integer' })
  const rate = await addField(moduleId, { name: 'rate', type: 'decimal' })
  const link = await addField(moduleId, { name: 'link', type: 'relation', config: { targetModuleId: moduleId, multiple: false } })
  return { moduleId, memo: must(fieldIds.memo, '足した'), priority, axis, listed, lo, hi, rate, link }
}

describe('テーブル LY 行の形を書く', () => {
  it('LY1 形が契約に合わない(段が 0 か 3 以上・段の項目が 0 か 5 以上・field と range のどちらでもない・知らないキー)→ 400 invalid_body', async () => {
    const c = await company('ly1')
    const item = { field: c.memo }
    for (const bad of [
      { lines: [] },
      { lines: [[item], [item], [item]] },
      { lines: [[]] },
      { lines: [[item, item, item, item, item]] },
      { lines: [[{ other: 1 }]] },
      { lines: [[{ field: c.memo, caption: true }]] },
      { lines: [[item]], extra: 1 },
    ])
      expect(await errorOf(await setLayout(c.moduleId, bad))).toEqual({ status: 400, error: 'invalid_body' })
    expect((await def(c.moduleId)).rowLayout).toBeNull()
  })

  it('LY2 null → 200。既定に戻す', async () => {
    const c = await company('ly2')
    expect((await setLayout(c.moduleId, { lines: [[{ field: c.memo }]] })).status).toBe(200)
    expect((await setLayout(c.moduleId, null)).status).toBe(200)
    expect((await def(c.moduleId)).rowLayout).toBeNull()
  })

  it('LY3 そのモジュールのフィールドでない(無い・ほかのモジュール)→ 400 invalid_value', async () => {
    const c = await company('ly3')
    const other = await addModule('ly3_other', ['x'])
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ field: 999999 }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'not_in_module' } })
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ field: must(other.fieldIds.x, '足した') }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'not_in_module' } })
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ range: [c.lo, 999999] }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'not_in_module' } })
  })

  it('LY4 relation → 400 invalid_value', async () => {
    const c = await company('ly4')
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ field: c.link }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'relation' } })
  })

  it('LY5 同じフィールドが 2 回(段をまたぐ・range の中を含む)→ 400 invalid_value', async () => {
    const c = await company('ly5')
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ field: c.memo }], [{ field: c.memo }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'duplicate' } })
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ range: [c.lo, c.lo] }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'duplicate' } })
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ range: [c.lo, c.hi] }, { field: c.hi }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'duplicate' } })
  })

  it('LY6 range のどちらかが integer でない → 400 invalid_value', async () => {
    const c = await company('ly6')
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ range: [c.lo, c.priority] }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'range_type' } })
    expect(await layoutRefusal(await setLayout(c.moduleId, { lines: [[{ range: [c.memo, c.hi] }]] }))).toEqual({ status: 400, error: 'invalid_value', detail: { rowLayout: 'range_type' } })
  })

  it('LY7 合う → 200(廃止したフィールドを含んでよい)。応答の rowLayout は書いた形のまま', async () => {
    const c = await company('ly7')
    expect((await patch(`/api/fields/${c.memo}`, { archived: true })).status).toBe(200)
    const layout = { lines: [[{ field: c.priority }, { field: c.axis }], [{ range: [c.lo, c.hi] }, { field: c.listed }, { field: c.memo }]] }
    expect((await setLayout(c.moduleId, layout)).status).toBe(200)
    expect((await def(c.moduleId)).rowLayout).toEqual(layout)
    // 省けば変えない
    expect((await patch(`/api/modules/${c.moduleId}`, { label: '企業' })).status).toBe(200)
    expect((await def(c.moduleId)).rowLayout).toEqual(layout)
  })
})

describe('フィールドの単位・短い名前と選択肢の色(データモデル §2.24)', () => {
  it('書いて読める・null で消せる・空の字と一式に無い色は 400 invalid_body', async () => {
    const c = await company('looks')
    expect((await patch(`/api/fields/${c.lo}`, { unit: '万円' })).status).toBe(200)
    expect((await patch(`/api/fields/${c.listed}`, { shortLabel: '上場' })).status).toBe(200)
    const option = must((await def(c.moduleId)).fields.find((f) => f.id === c.axis)?.options[0], '選択肢 A')
    expect((await patch(`/api/options/${option.id}`, { color: 'blue' })).status).toBe(200)
    let d = await def(c.moduleId)
    expect(d.fields.find((f) => f.id === c.lo)).toMatchObject({ unit: '万円', shortLabel: null })
    expect(d.fields.find((f) => f.id === c.listed)).toMatchObject({ unit: null, shortLabel: '上場' })
    expect(d.fields.find((f) => f.id === c.axis)?.options.map((o) => [o.label, o.color])).toEqual([
      ['A', 'blue'],
      ['B', null],
    ])
    expect((await patch(`/api/options/${option.id}`, { color: 'gray' })).status).toBe(200)
    expect((await patch(`/api/fields/${c.lo}`, { unit: null })).status).toBe(200)
    d = await def(c.moduleId)
    expect(d.fields.find((f) => f.id === c.lo)?.unit).toBeNull()
    expect(d.fields.find((f) => f.id === c.axis)?.options[0]?.color).toBe('gray')
    expect(await errorOf(await patch(`/api/fields/${c.lo}`, { unit: '  ' }))).toEqual({ status: 400, error: 'invalid_body' })
    expect(await errorOf(await patch(`/api/options/${option.id}`, { color: 'green' }))).toEqual({ status: 400, error: 'invalid_body' })
  })
  it('DF4 単位を数でない型に・短い名前を tristate でない型に送る → 400 invalid_value(null で消すのはどの型でも 200)', async () => {
    const c = await company('looks_df4')
    expect(await errorOf(await patch(`/api/fields/${c.memo}`, { unit: '円' }))).toEqual({ status: 400, error: 'invalid_value' })
    expect(await errorOf(await patch(`/api/fields/${c.lo}`, { shortLabel: '下' }))).toEqual({ status: 400, error: 'invalid_value' })
    expect((await patch(`/api/fields/${c.memo}`, { unit: null, shortLabel: null })).status).toBe(200)
    // 数の型(integer・decimal)の単位と tristate の短い名前は通る
    expect((await patch(`/api/fields/${c.rate}`, { unit: '%' })).status).toBe(200)
    expect((await patch(`/api/fields/${c.listed}`, { shortLabel: '上場' })).status).toBe(200)
    const d = await def(c.moduleId)
    expect(d.fields.find((f) => f.id === c.rate)?.unit).toBe('%')
    expect(d.fields.find((f) => f.id === c.listed)?.shortLabel).toBe('上場')
    expect(d.fields.find((f) => f.id === c.memo)).toMatchObject({ unit: null, shortLabel: null })
    expect(d.fields.find((f) => f.id === c.lo)?.shortLabel).toBeNull()
  })
})
