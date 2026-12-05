import { describe, expect, it } from 'vitest'
import { emptyFilter, filterOfSaved, filterPath, leafText, queryOfFilter, readFilter, sortTargetsOf, targetsOf, type Module } from './filter'
import type { SavedSearch } from './saved-search'
import type { Field } from './vals'

const field = (id: number, type: string, more: Partial<Field> = {}): Field => ({
  id,
  name: `f${id}`,
  label: `F${id}`,
  description: '',
  type,
  config: {},
  blockId: null,
  sortOrder: id,
  listOrder: null,
  archived: false,
  options: [],
  ...more,
})
const mod = (fields: Field[]) => ({ id: 3, fields }) as unknown as Module

describe('targetsOf と sortTargetsOf', () => {
  it('対象 = 題・有効なフィールド(関連と廃止を除く)・タグ・メモ・日付・語。横断は共通の項目だけ', () => {
    const m = mod([field(1, 'text'), field(2, 'relation'), field(3, 'integer', { archived: true }), field(4, 'tristate')])
    expect(targetsOf(m).map((t) => `${t.key}:${t.kind}`)).toEqual(['title:title', '1:text', '4:tristate', 'tag:tag', 'body:body', 'updated_at:date', 'created_at:date', 'words:words'])
    expect(targetsOf(undefined).map((t) => t.key)).toEqual(['title', 'tag', 'body', 'updated_at', 'created_at', 'words'])
  })
  it('並べられるのは共通の項目と text・integer・rating(既定 = 直した日)', () => {
    const m = mod([field(1, 'text'), field(2, 'enum'), field(3, 'rating')])
    expect(sortTargetsOf(m).map((s) => s.key)).toEqual([null, 'created_at', 'title', '1', '3'])
  })
})

describe('leafText', () => {
  const m = mod([field(1, 'enum', { label: '地域', options: [{ id: 9, label: '静岡', sortOrder: 0, archived: false }] }), field(2, 'rating', { label: '評価' }), field(3, 'tristate', { label: '外気浴' })])
  const targets = targetsOf(m)
  it('型ごとの文(選択肢はラベル・評価は星・三値は状態)', () => {
    expect(leafText({ op: 'eq', field: 1, value: 9 }, targets, [])).toBe('地域 が 静岡')
    expect(leafText({ op: 'gte', field: 2, value: 4 }, targets, [])).toBe('評価 以上 ★4')
    expect(leafText({ op: 'state', field: 3, states: ['yes', 'blank'] }, targets, [])).toBe('外気浴 が あり・未記入')
    expect(leafText({ op: 'contains', field: 'title', value: 'サウナ' }, targets, [])).toBe('題 が「サウナ」を含む')
    expect(leafText({ op: 'tag', tagId: 5 }, targets, [{ id: 5, name: '遠征' }])).toBe('タグ「遠征」が付いている')
    expect(leafText({ op: 'text', value: '水風呂' }, targets, [])).toBe('どこかに「水風呂」を含む')
  })
  it('今のモジュールに無い対象は「読めない項目」', () => {
    expect(leafText({ op: 'eq', field: 99, value: 1 }, targets, [])).toContain('(読めない項目)')
  })
})

describe('URL と保存条件', () => {
  it('絞り込みは ?f= に置き、読み直すと同じ形。何も絞らなければ ?f= を付けない', () => {
    const f = { moduleId: 3, leaves: [{ op: 'contains' as const, field: 'title' as const, value: 'a&b' }], sortField: '7', sortDirection: 'asc' as const }
    const path = filterPath(f)
    expect(path.startsWith('/m/3?f=')).toBe(true)
    expect(readFilter(new URLSearchParams(path.split('?')[1]).get('f'), 3)).toEqual(f)
    expect(filterPath(emptyFilter(null))).toBe('/all')
  })
  it('読めない ?f= は undefined', () => {
    expect(readFilter('{', 3)).toBeUndefined()
    expect(readFilter('{"l":1,"s":null,"d":"desc"}', 3)).toBeUndefined()
    expect(readFilter(null, 3)).toBeUndefined()
    // 葉の形でないもの(キーの足りない三値・OR のグループ)
    expect(readFilter('{"l":[{"op":"state","field":5}],"s":null,"d":"desc"}', 3)).toBeUndefined()
    expect(readFilter('{"l":[{"op":"or","children":[]}],"s":null,"d":"desc"}', 3)).toBeUndefined()
    expect(readFilter('{"l":[{"op":"state","field":5,"states":["yes"]},{"op":"tag","tagId":2}],"s":null,"d":"desc"}', 3)?.leaves).toHaveLength(2)
  })
  it('保存条件は根が and で子が葉だけのときだけ条件を読む(OR・入れ子は始めから)', () => {
    const saved = (condition: SavedSearch['condition']) => ({ id: 1, name: 'x', moduleId: 3, condition, sortField: 'title', sortDirection: 'asc', showOnHome: false, homeCount: 5, sortOrder: 0 }) as SavedSearch
    const leaf = { op: 'text' as const, value: 'a' }
    expect(filterOfSaved(saved({ op: 'and', children: [leaf] })).leaves).toEqual([leaf])
    expect(filterOfSaved(saved({ op: 'or', children: [leaf] })).leaves).toEqual([])
    expect(filterOfSaved(saved({ op: 'and', children: [{ op: 'or', children: [leaf] }] }))).toMatchObject({ leaves: [], sortField: 'title', sortDirection: 'asc' })
  })
  it('探す体: 横断は moduleId を省き、並びの既定は省く', () => {
    expect(queryOfFilter(emptyFilter(null), 200)).toEqual({ condition: { op: 'and', children: [] }, sortDirection: 'desc', limit: 200 })
  })
})
