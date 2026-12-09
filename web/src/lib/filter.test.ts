import { describe, expect, it } from 'vitest'
import { field } from './field.fixture'
import { savedSearch } from './saved-search.fixture'
import { listPath } from './saved-search'
import {
  canEditLeaf,
  draftOf,
  emptyFilter,
  filterOfSaved,
  filterPath,
  freshDraft,
  leafOf,
  leafText,
  OPS,
  pickableTags,
  queryOfFilter,
  readFilter,
  sortTargetsOf,
  targetsOf,
  withModule,
  type Draft,
  type Leaf,
  type Module,
  type Target,
} from './filter'
import type { SavedSearch } from './saved-search'
import type { Field } from './vals'

const mod = (fields: Field[]) => ({ id: 3, fields }) as unknown as Module

describe('targetsOf と sortTargetsOf', () => {
  it('対象 = 題・有効なフィールド(関連と廃止を除く)・タグ・メモ・日付・語。横断は共通の項目だけ', () => {
    // 型の表で条件にできない型(関連)は出さない(サーバーが断る対象を出さない)
    const m = mod([field(1, 'text'), field(2, 'relation'), field(3, 'integer', { archived: true }), field(4, 'tristate')])
    expect(targetsOf(m).map((t) => `${t.key}:${t.kind}`)).toEqual(['title:text', '1:text', '4:tristate', 'tag:tag', 'body:body', 'updated_at:date', 'created_at:date', 'words:words'])
    expect(targetsOf(undefined).map((t) => t.key)).toEqual(['title', 'tag', 'body', 'updated_at', 'created_at', 'words'])
  })
  it('並べられるのは共通の項目と text・integer・rating(既定 = 直した日)', () => {
    const m = mod([field(1, 'text'), field(2, 'enum'), field(3, 'rating')])
    expect(sortTargetsOf(m).map((s) => s.key)).toEqual([null, 'created_at', 'title', '1', '3'])
  })
})

describe('leafText', () => {
  const m = mod([
    field(1, 'enum', { label: '地域', options: [{ id: 9, label: '静岡', color: null, sortOrder: 0, archived: false }] }),
    field(2, 'rating', { label: '評価' }),
    field(3, 'tristate', { label: '外気浴' }),
    field(4, 'integer', { label: '料金', unit: '円' }),
    field(5, 'decimal', { label: '温度' }),
  ])
  const targets = targetsOf(m)
  it('型ごとの文(選択肢はラベル・評価は星・三値は状態)', () => {
    expect(leafText({ op: 'eq', field: 1, value: 9 }, targets, [])).toBe('地域 が 静岡')
    expect(leafText({ op: 'gte', field: 2, value: 4 }, targets, [])).toBe('評価 以上 ★4')
    expect(leafText({ op: 'state', field: 3, states: ['yes', 'blank'] }, targets, [])).toBe('外気浴 が あり・未記入')
    expect(leafText({ op: 'contains', field: 'title', value: 'サウナ' }, targets, [])).toBe('題 が「サウナ」を含む')
    expect(leafText({ op: 'tag', tagId: 5 }, targets, [{ id: 5, name: '遠征', used: true }])).toBe('タグ「遠征」が付いている')
    expect(leafText({ op: 'text', value: '水風呂' }, targets, [])).toBe('どこかに「水風呂」を含む')
    // 数は行と同じ桁区切りと単位(表 RV の RV7)
    expect(leafText({ op: 'gte', field: 4, value: 12000 }, targets, [])).toBe('料金 以上 12,000円')
    expect(leafText({ op: 'lte', field: 5, value: 1234.5 }, targets, [])).toBe('温度 以下 1,234.5')
  })
  it('今のモジュールに無い対象は「読めない項目」', () => {
    expect(leafText({ op: 'eq', field: 99, value: 1 }, targets, [])).toContain('(読めない項目)')
  })
})

describe('表 FA 絞り込みを当てる・表 FL の ?f=', () => {
  it('FA2 FL2 絞り込みは ?f= に置き、読み直すと同じ形', () => {
    const f = { moduleId: 3, leaves: [{ op: 'contains' as const, field: 'title' as const, value: 'a&b' }], sortField: '7', sortDirection: 'asc' as const }
    const path = filterPath(f)
    expect(path.startsWith('/m/3?f=')).toBe(true)
    expect(readFilter(new URLSearchParams(path.split('?')[1]).get('f'), 3)).toEqual(f)
    // 条件が無くても並びが既定でなければ ?f= に置く
    expect(filterPath({ ...emptyFilter(3), sortField: 'title' })).toMatch(/^\/m\/3\?f=/)
  })
  it('FA1 条件が 0 で並びが既定なら ?f= を付けない(全部外すも同じ)', () => {
    expect(filterPath(emptyFilter(null))).toBe('/all')
    expect(filterPath(emptyFilter(3))).toBe('/m/3')
  })
  it('FL3 読めない ?f=(JSON でない・葉の形でない・OR や入れ子)は undefined', () => {
    expect(readFilter('{', 3)).toBeUndefined()
    expect(readFilter('{"l":1,"s":null,"d":"desc"}', 3)).toBeUndefined()
    expect(readFilter(null, 3)).toBeUndefined()
    // 葉の形でないもの(キーの足りない三値・OR のグループ)
    expect(readFilter('{"l":[{"op":"state","field":5}],"s":null,"d":"desc"}', 3)).toBeUndefined()
    expect(readFilter('{"l":[{"op":"or","children":[]}],"s":null,"d":"desc"}', 3)).toBeUndefined()
    // 三値の状態でない名前(Object の持つ名前 constructor も)
    expect(readFilter('{"l":[{"op":"state","field":5,"states":["constructor"]}],"s":null,"d":"desc"}', 3)).toBeUndefined()
    expect(readFilter('{"l":[{"op":"state","field":5,"states":["yes"]},{"op":"tag","tagId":2}],"s":null,"d":"desc"}', 3)?.leaves).toHaveLength(2)
  })
  it('FA3 FA4 保存条件は根が and で子が葉だけのときだけ条件を読む(OR・入れ子は条件の無い形から。並びは読む)', () => {
    const saved = (condition: SavedSearch['condition']) => savedSearch({ condition, sortField: 'title', sortDirection: 'asc' })
    const leaf = { op: 'text' as const, value: 'a' }
    expect(filterOfSaved(saved({ op: 'and', children: [leaf] })).leaves).toEqual([leaf])
    expect(filterOfSaved(saved({ op: 'or', children: [leaf] })).leaves).toEqual([])
    expect(filterOfSaved(saved({ op: 'and', children: [{ op: 'or', children: [leaf] }] }))).toMatchObject({ leaves: [], sortField: 'title', sortDirection: 'asc' })
    // 並びを省いて保存した条件は API が updated_at で返す → 既定(null)にそろえ、条件が空なら ?f= の無い一覧に移る
    const plain = filterOfSaved(savedSearch({ moduleId: 3, condition: { op: 'and', children: [] }, sortField: 'updated_at', sortDirection: 'desc' }))
    expect(plain.sortField).toBeNull()
    expect(filterPath(plain)).toBe(listPath(3))
  })
  it('探す体: 横断は moduleId を省き、並びの既定は省く', () => {
    expect(queryOfFilter(emptyFilter(null), 200)).toEqual({ condition: { op: 'and', children: [] }, sortDirection: 'desc', limit: 200 })
  })
})

describe('FA5 モジュールを替える(withModule)', () => {
  const f = { moduleId: 3, leaves: [{ op: 'text' as const, value: 'a' }], sortField: 'title', sortDirection: 'asc' as const }
  it('FA5 替えたら条件と並びを始めに戻し、同じモジュールを選び直しても今のまま', () => {
    expect(withModule(f, 5)).toEqual({ moduleId: 5, leaves: [], sortField: null, sortDirection: 'desc' })
    expect(withModule(f, null)).toEqual(emptyFilter(null))
    expect(withModule(f, 3)).toBe(f)
  })
})

describe('表 FV 条件の値(leafOf)', () => {
  const m = mod([field(1, 'text'), field(2, 'integer'), field(3, 'rating'), field(4, 'enum'), field(5, 'tristate'), field(6, 'decimal'), field(7, 'date')])
  const targets = targetsOf(m)
  const t = (key: string) => targets.find((x) => x.key === key) as Target
  const leaf = (key: string, d: Partial<Draft>) => leafOf({ ...freshDraft(t(key)), ...d }, t(key))
  it('FV1 題・テキスト: 前後の空白を除いて空でない。含むは除いた字・一致は空白を残す', () => {
    expect(leaf('title', { text: '  ' })).toBeUndefined()
    expect(leaf('title', { text: ' サウナ ' })).toEqual({ op: 'contains', field: 'title', value: 'サウナ' })
    expect(leaf('1', { op: 'eq', text: ' a ' })).toEqual({ op: 'eq', field: 1, value: ' a ' })
    expect(leaf('1', { op: 'not_contains', text: 'b' })).toEqual({ op: 'not_contains', field: 1, value: 'b' })
  })
  it('FV2 メモ: 含む・含まない', () => {
    expect(leaf('body', { text: '' })).toBeUndefined()
    expect(leaf('body', { text: '水風呂' })).toEqual({ op: 'contains', field: 'body', value: '水風呂' })
  })
  it('FV3 数・評価: 整数だけ', () => {
    expect(leaf('2', { text: '1.5' })).toBeUndefined()
    expect(leaf('2', { text: 'a' })).toBeUndefined()
    expect(leaf('2', { op: 'lte', text: '-3' })).toEqual({ op: 'lte', field: 2, value: -3 })
    // 安全な整数の外は足せない(Infinity は JSON で null になる)
    expect(leaf('2', { text: '9007199254740992' })).toBeUndefined()
    expect(leaf('2', { text: '9007199254740991' })).toEqual({ op: 'gte', field: 2, value: 9007199254740991 })
    expect(leaf('3', { text: '4' })).toEqual({ op: 'gte', field: 3, value: 4 })
  })
  it('FV4 選択肢: 選んだら が・でない', () => {
    expect(leaf('4', { text: '' })).toBeUndefined()
    expect(leaf('4', { op: 'ne', text: '9' })).toEqual({ op: 'ne', field: 4, value: 9 })
  })
  it('FV5 三値: 状態を 1 つ以上', () => {
    expect(leaf('5', { states: [] })).toBeUndefined()
    expect(leaf('5', { states: ['yes', 'blank'] })).toEqual({ op: 'state', field: 5, states: ['yes', 'blank'] })
  })
  it('FV6 日付: YYYY-MM-DD で 以後・以前', () => {
    expect(leaf('updated_at', { text: '2026-1-5' })).toBeUndefined()
    expect(leaf('created_at', { op: 'lte', text: '2026-12-05' })).toEqual({ op: 'lte', field: 'created_at', value: '2026-12-05' })
  })
  it('FV10 小数: 数(小数を含む)で 以上・以下・と同じ・と違う', () => {
    expect(OPS[t('6').kind].map((o) => o.op)).toEqual(['gte', 'lte', 'eq', 'ne'])
    expect(leaf('6', { text: 'a' })).toBeUndefined()
    expect(leaf('6', { text: '1.' })).toBeUndefined()
    expect(leaf('6', { text: ' -0.25 ' })).toEqual({ op: 'gte', field: 6, value: -0.25 })
    expect(leaf('6', { op: 'eq', text: '3' })).toEqual({ op: 'eq', field: 6, value: 3 })
    // 有効数字 15 桁を超える字は丸まるので足せない
    expect(leaf('6', { text: '1.0000000000000001' })).toBeUndefined()
    // 指数で書かれた数も、直すときは指数を使わない字で読み込む
    const d = draftOf({ op: 'gte', field: 6, value: 1e-7 }, targets)
    expect(d.text).toBe('0.0000001')
    expect(leafOf(d, t('6'))).toEqual({ op: 'gte', field: 6, value: 1e-7 })
  })
  it('FV11 日付のフィールド: YYYY-MM-DD で 以後・以前・と同じ・と違う', () => {
    expect(OPS[t('7').kind].map((o) => o.op)).toEqual(['gte', 'lte', 'eq', 'ne'])
    expect(leaf('7', { text: '2026-1-5' })).toBeUndefined()
    expect(leaf('7', { op: 'eq', text: '2026-12-05' })).toEqual({ op: 'eq', field: 7, value: '2026-12-05' })
  })
  it('FV7 タグ: 選んだら 付いている・付いていない', () => {
    expect(leaf('tag', { text: '' })).toBeUndefined()
    expect(leaf('tag', { op: 'not_tag', text: '7' })).toEqual({ op: 'not_tag', tagId: 7 })
    // 選び欄は消していないレコードに付いたタグと、直す条件の今のタグ(統合の元・削除したタグは出さない)
    const tags = [
      { id: 1, name: 'a', used: true },
      { id: 2, name: 'b', used: false },
      { id: 3, name: 'c', used: false },
    ]
    expect(pickableTags(tags, '').map((t) => t.id)).toEqual([1])
    expect(pickableTags(tags, '3').map((t) => t.id)).toEqual([1, 3])
  })
  it('FV8 どこかに語を含む: 前後の空白を除いて空でない', () => {
    expect(leaf('words', { text: ' ' })).toBeUndefined()
    expect(leaf('words', { text: ' 湯 ' })).toEqual({ op: 'text', value: '湯' })
  })
  it('FV9 直す条件の項目が今は選べない(廃止したフィールドなど)なら直せない', () => {
    const gone: Leaf = { op: 'eq', field: 99, value: 1 }
    expect(canEditLeaf(gone, targets)).toBe(false)
    expect(canEditLeaf({ op: 'eq', field: 2, value: 1 }, targets)).toBe(true)
    // API が受けるが選び欄に無い比べ方(gt・lt)も直せない(別の比べ方で出して黙って変えない)。一覧の文には出す
    expect(canEditLeaf({ op: 'gt', field: 2, value: 100 }, targets)).toBe(false)
    expect(leafText({ op: 'gt', field: 2, value: 100 }, targets, [])).toContain('より大きい 100')
    expect(leafText({ op: 'lt', field: 'created_at', value: '2026-12-05' }, targets, [])).toContain('より前 2026-12-05')
  })
  it('直すときは葉から下書きを作り、同じ葉に戻る', () => {
    const leaves: Leaf[] = [
      { op: 'ne', field: 4, value: 9 },
      { op: 'state', field: 5, states: ['no'] },
      { op: 'tag', tagId: 7 },
      { op: 'text', value: '湯' },
    ]
    for (const l of leaves) expect(leafOf(draftOf(l, targets), t(draftOf(l, targets).key))).toEqual(l)
  })
})
