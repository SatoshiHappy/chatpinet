// レコードの画面(見た目.md の「画面: 一覧とレコード」)の表 RT・RF・RG・RL
import { describe, expect, it } from 'vitest'
import { field, module } from './field.fixture'
import { fieldCell, recordTabs, refLabel, relatedTabs, showsTabList, summaryOf, tagPath, updatedText } from './record-view'
import { readFilter } from './filter'
import css from '../styles.css?raw'
import themeCss from '../../shared/theme.css?raw'

type Link = { fieldId: number; recordId: number; moduleId: number; title: string; vals: Record<string, unknown> }
const rec = (over: { vals?: Record<string, unknown>; body?: string; refs?: (Link & { deleted: boolean })[]; referencedBy?: Link[] } = {}) => ({
  vals: {},
  body: '',
  refs: [],
  referencedBy: [],
  ...over,
})
const memo = field(1, 'text')
const place = field(2, 'text', { blockId: 10, sortOrder: 1 })
const bath = field(3, 'integer', { blockId: 11 })
const target = module(5, [], { label: '飲食店' })
const link = field(4, 'relation', { config: { targetModuleId: 5, multiple: true } })
const blocks = [
  { id: 11, name: 'お風呂', sortOrder: 2 },
  { id: 10, name: '記録', sortOrder: 1 },
]
const sauna = module(3, [memo, place, bath, link], { blocks })

describe('表 RT レコードの箱のタブ(recordTabs)', () => {
  it('RT1 RT2 RT4 ブロックの外は先頭の「基本」・ブロックは並びの順にブロック名・本文は最後の「メモ」', () => {
    const tabs = recordTabs(sauna, rec({ vals: { 1: 'a', 2: 'b', 3: 15 }, body: '# 本文' }), [])
    expect(tabs.map((t) => t.label)).toEqual(['基本', '記録', 'お風呂', 'メモ'])
    expect(tabs[3]).toEqual({ key: 'memo', label: 'メモ', body: '# 本文' })
  })
  it('RT3 出す値の無いまとまりは出さない(廃止したフィールドの値も出さない = VS4)', () => {
    const archived = module(3, [memo, { ...place, archived: true }, bath], { blocks })
    expect(recordTabs(archived, rec({ vals: { 2: 'b', 3: 15 } }), []).map((t) => t.label)).toEqual(['お風呂'])
  })
  it('RT5 本文が空(空白だけを含む)ならメモを出さない', () => {
    expect(recordTabs(sauna, rec({ vals: { 1: 'a' }, body: ' \n ' }), []).map((t) => t.label)).toEqual(['基本'])
  })
  it('RT6 タブが 0(題とタグだけのレコード)ならタブの列も板も出さない', () => {
    const tabs = recordTabs(sauna, rec(), [])
    expect(tabs).toEqual([])
    expect(showsTabList(tabs)).toBe(false)
  })
  it('RT7 タブが 1 つならタブの列を出さず板だけ。2 つからタブの列', () => {
    expect(showsTabList(recordTabs(sauna, rec({ body: 'メモだけ' }), []))).toBe(false)
    expect(showsTabList(recordTabs(sauna, rec({ vals: { 1: 'a' }, body: 'メモ' }), []))).toBe(true)
  })
})

describe('表 RF レコードの項目の出し方(fieldCell)', () => {
  const cell = (f: ReturnType<typeof field>, v: unknown) => fieldCell(f, rec({ vals: { [String(f.id)]: v } }), [])
  it('RF1 http:// か https:// で始まり空白の無い字はリンク(1 行)。javascript: や空白を含むものはリンクにしない', () => {
    expect(cell(memo, 'https://example.com/shikiji')).toEqual({ field: memo, wide: true, kind: 'link', href: 'https://example.com/shikiji' })
    expect(cell(memo, 'http://a.example')).toMatchObject({ kind: 'link' })
    expect(cell(memo, 'HTTPS://A.example')).toMatchObject({ kind: 'link' })
    expect(cell(memo, 'javascript:alert(1)')).toMatchObject({ kind: 'text', wide: false })
    expect(cell(memo, 'https://a.example を見る')).toMatchObject({ kind: 'text' })
  })
  it('RF2 改行がある・20 字より長い字は 1 行(改行は残す)', () => {
    expect(cell(memo, '1 行目\n2 行目')).toEqual({ field: memo, wide: true, kind: 'text', text: '1 行目\n2 行目' })
    expect(cell(memo, 'あ'.repeat(21))).toMatchObject({ wide: true })
  })
  it('RF3 それ以外の字は半分(ちょうど 20 字も)', () => {
    expect(cell(memo, 'あ'.repeat(20))).toEqual({ field: memo, wide: false, kind: 'text', text: 'あ'.repeat(20) })
  })
  it('RF4 数は桁区切りと単位、三値は あり / なし / 不明(半分)', () => {
    expect(cell(field(6, 'integer'), 1500)).toMatchObject({ wide: false, kind: 'text', text: '1,500' })
    expect(cell(field(6, 'integer', { unit: '円' }), 1500)).toMatchObject({ text: '1,500円' })
    expect(cell(field(6, 'tristate'), 'yes')).toMatchObject({ wide: false, text: 'あり' })
    expect(cell(field(6, 'tristate'), 'no')).toMatchObject({ text: 'なし' })
    expect(cell(field(6, 'tristate'), 'unknown')).toMatchObject({ text: '不明' })
  })
  it('RF11 小数は数のまま、日付は YYYY/MM/DD(半分)', () => {
    expect(cell(field(6, 'decimal'), 0.5)).toMatchObject({ wide: false, kind: 'text', text: '0.5' })
    expect(cell(field(6, 'decimal'), 1e-7)).toMatchObject({ text: '0.0000001' })
    expect(cell(field(6, 'date'), '2026-01-02')).toMatchObject({ wide: false, kind: 'text', text: '2026/01/02' })
  })
  it('RF5 評価は星(半分)', () => {
    expect(cell(field(6, 'rating'), 4)).toMatchObject({ wide: false, kind: 'stars', value: 4 })
  })
  it('RF6 選択肢はラベル(廃止は「廃止」と添える)。複数は「・」でつないで 1 行', () => {
    const options = [
      { id: 1, label: '静岡', color: null, sortOrder: 0, archived: false },
      { id: 2, label: '東京', color: null, sortOrder: 1, archived: true },
    ]
    expect(cell(field(6, 'enum', { options }), 2)).toMatchObject({ wide: false, kind: 'text', text: '東京(廃止)' })
    expect(cell(field(6, 'enum', { options, config: { multiple: true } }), [1, 2])).toMatchObject({ wide: true, text: '静岡・東京(廃止)' })
  })
  const refs = (deleted: boolean) => [{ fieldId: 4, recordId: 9, moduleId: 5, title: 'しきじ食堂', deleted, vals: {} }]
  it('RF7 関連は札(指す先のモジュールと題)を 1 行に。押せる', () => {
    const c = fieldCell(link, rec({ refs: refs(false) }), [target])
    expect(c).toEqual({ field: link, wide: true, kind: 'refs', refs: [{ recordId: 9, title: 'しきじ食堂', module: target, deleted: false }] })
    expect(c?.kind === 'refs' && refLabel(c.refs[0]!)).toBe('しきじ食堂')
  })
  it('RF8 指す先が消されたら札に「削除済み」と添える(押せない = deleted)', () => {
    const c = fieldCell(link, rec({ refs: refs(true) }), [target])
    expect(c?.kind === 'refs' && c.refs[0]).toMatchObject({ deleted: true })
    expect(c?.kind === 'refs' && refLabel(c.refs[0]!)).toBe('しきじ食堂(削除済み)')
  })
  it('RF9 指す先のモジュールが廃止なら札に「廃止」と添える(押せる)', () => {
    const c = fieldCell(link, rec({ refs: refs(false) }), [{ ...target, archived: true }])
    expect(c?.kind === 'refs' && refLabel(c.refs[0]!)).toBe('しきじ食堂(廃止)')
  })
  it('RF10 値が無ければ出さない(関連は指す先が 0)', () => {
    expect(cell(memo, undefined)).toBeUndefined()
    expect(fieldCell(link, rec(), [target])).toBeUndefined()
  })
})

describe('表 RG レコードの箱の頭', () => {
  it('RG1 題は 20 の太字で、モジュールの色の蛍光ペンを字の下 4 分の 1 に引く(styles.css の .rec-title)', () => {
    expect(css).toMatch(/\.rec-title \{[^}]*font-size: var\(--size-title\);[^}]*font-weight: 700;/)
    expect(css).toContain('.rec-title > span { padding-inline: 2px; background: linear-gradient(transparent 75%, var(--mc-bg) 75%); }')
    expect(themeCss).toMatch(/--size-title: 20px;/)
  })
  it('RG2 直した日は「M月D日に直した」、今年でなければ年も付ける', () => {
    expect(updatedText(new Date(2026, 11, 3, 9).toISOString(), new Date(2026, 11, 5))).toBe('12月3日に直した')
    expect(updatedText(new Date(2026, 0, 1, 0, 30).toISOString(), new Date(2026, 11, 31, 23))).toBe('1月1日に直した')
    expect(updatedText(new Date(2025, 11, 31, 23).toISOString(), new Date(2026, 0, 1))).toBe('2025年12月31日に直した')
  })
  it('RG3 RG4 タグの札の行き先は、そのタグの葉だけの横断の一覧(/all?f=)', () => {
    const path = tagPath(12)
    expect(path.startsWith('/all?f=')).toBe(true)
    expect(readFilter(new URLSearchParams(path.slice('/all?'.length)).get('f'), null)?.leaves).toEqual([{ op: 'tag', tagId: 12 }])
  })
})

describe('表 RL 関連の箱(relatedTabs)', () => {
  const area = field(21, 'enum', { listOrder: 1, options: [{ id: 1, label: '家族', color: null, sortOrder: 0, archived: false }] })
  const term = field(22, 'text', { listOrder: 2 })
  const trips = module(7, [area, term], { label: '旅行', sortOrder: 1 })
  const books = module(8, [], { label: '本', sortOrder: 0 })
  const to = (recordId: number, moduleId: number, deleted = false) => ({ fieldId: 4, recordId, moduleId, title: `R${recordId}`, deleted, vals: {} })
  const by = (recordId: number, moduleId: number, vals: Record<string, unknown> = {}) => ({ fieldId: 30, recordId, moduleId, title: `R${recordId}`, vals })
  it('RL1 つながりが無い(消した指す先だけ)なら箱を出さない', () => {
    expect(relatedTabs(sauna, rec(), [trips])).toEqual([])
    expect(relatedTabs(sauna, rec({ refs: [to(1, 7, true)] }), [trips])).toEqual([])
  })
  it('RL2 モジュールごとのタブ(件数 = 行の数)。並びはメニューの順(sort_order・id)', () => {
    const tabs = relatedTabs(sauna, rec({ refs: [to(1, 7)], referencedBy: [by(2, 8), by(3, 7)] }), [trips, books])
    expect(tabs.map((t) => [t.label, t.rows.length])).toEqual([
      ['本', 1],
      ['旅行', 2],
    ])
  })
  it('RL3 同じレコードを指し、指されもするなら 1 行', () => {
    expect(relatedTabs(sauna, rec({ refs: [to(1, 7)], referencedBy: [by(1, 7)] }), [trips])[0]?.rows).toHaveLength(1)
  })
  it('RL4 消した指す先は関連の箱に出さない', () => {
    expect(relatedTabs(sauna, rec({ refs: [to(1, 7, true), to(2, 7)] }), [trips])[0]?.rows.map((r) => r.recordId)).toEqual([2])
  })
  it('RL5 つながったモジュールが廃止ならタブの名前に「廃止」と添える', () => {
    expect(relatedTabs(sauna, rec({ referencedBy: [by(1, 7)] }), [{ ...trips, archived: true }])[0]?.label).toBe('旅行(廃止)')
  })
  it('RL6 行は題と短い説明(一覧の列の値を表 LV の出す順に先頭から 2 つ「・」でつなぐ。無ければ空)', () => {
    const tabs = relatedTabs(sauna, rec({ referencedBy: [by(1, 7, { 22: '2026-11-22〜23', 21: 1 }), by(2, 7)] }), [trips])
    expect(tabs[0]?.rows).toEqual([
      { recordId: 1, title: 'R1', summary: '家族・2026-11-22〜23' },
      { recordId: 2, title: 'R2', summary: '' },
    ])
    expect(summaryOf({ fields: [], rowLayout: null }, { 22: 'x' })).toBe('')
    // 行の形があれば行の項目の先頭 2 つ(範囲は 1 つ・単位を添える = 見た目.md の「レコードの行の形」)
    const lo = field(41, 'integer', { unit: '万円' })
    const hi = field(42, 'integer', { unit: '万円' })
    const listed = field(43, 'tristate', { label: '上場企業', shortLabel: '上場' })
    expect(summaryOf({ fields: [lo, hi, listed], rowLayout: { lines: [[{ range: [41, 42] }, { field: 43 }]] } }, { 41: 680, 42: 900, 43: 'yes' })).toBe('680〜900万円・◯上場')
  })
  it('RL7 廃止したフィールドで指す先は関連の箱に出さない(ブロックにも出ない = VS4)', () => {
    const archived = module(3, [{ ...link, archived: true }])
    expect(relatedTabs(archived, rec({ refs: [to(1, 7)] }), [trips])).toEqual([])
    expect(relatedTabs(archived, rec({ refs: [to(1, 7)], referencedBy: [by(2, 7)] }), [trips])[0]?.rows.map((r) => r.recordId)).toEqual([2])
  })
  it('RL7 指す側は廃止したフィールドで指していても出し、「廃止」と添える(ほかに有効なつながりがあれば添えない)', () => {
    const via = { ...link, id: 30, archived: true }
    const memos = module(9, [via], { label: 'メモ', sortOrder: 2 })
    expect(relatedTabs(sauna, rec({ referencedBy: [by(2, 9)] }), [memos])[0]?.rows.map((r) => r.title)).toEqual(['R2(廃止)'])
    expect(relatedTabs(sauna, rec({ refs: [to(2, 9)], referencedBy: [by(2, 9)] }), [memos])[0]?.rows.map((r) => r.title)).toEqual(['R2'])
  })
})
