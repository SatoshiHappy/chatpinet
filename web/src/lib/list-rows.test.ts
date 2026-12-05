// 見た目.md の表 LV(一覧の行の値)・表 LH(行の高さ)と、10 件ずつのページ(表 LP の LP4・LP5 の分け方)
import { describe, expect, it } from 'vitest'
import { field } from './field.fixture'
import { rowCells, rowHeight, toPages } from './list-rows'

const option = { id: 9, label: '東京', sortOrder: 0, archived: false }

describe('表 LV rowCells', () => {
  it('LV1 LV2 LV5 LV6 短い値(選択肢 = 札・あり = 緑の札・評価 = 星・数 = 字)は 2 行目。順は列の順', () => {
    const cols = [field(1, 'enum', { options: [option] }), field(2, 'tristate'), field(3, 'rating'), field(4, 'integer')]
    expect(rowCells(cols, { 1: 9, 2: 'yes', 3: 4 }).short.map((c) => [c.field.id, c.text, c.look])).toEqual([
      [1, '東京', 'option'],
      [2, 'あり', 'yes'],
      [3, '★★★★☆', 'stars'],
    ])
    expect(rowCells([field(4, 'integer')], { 4: 0 }).short[0]).toMatchObject({ text: '0', look: 'plain' })
  })
  it('LV3 LV4 なし = 薄い札・不明 = ただの字', () => {
    expect(rowCells([field(1, 'tristate')], { 1: 'no' }).short[0]).toMatchObject({ text: 'なし', look: 'no' })
    expect(rowCells([field(1, 'tristate')], { 1: 'unknown' }).short[0]).toMatchObject({ text: '不明', look: 'plain' })
  })
  it('LV7 テキストは 3 行目', () => {
    const { short, text } = rowCells([field(1, 'text')], { 1: 'a' })
    expect(short).toEqual([])
    expect(text.map((c) => [c.text, c.look])).toEqual([['a', 'plain']])
  })
  it('LV8 値の無い列は出さず、後ろの列で埋める', () => {
    expect(rowCells([field(1, 'tristate'), field(2, 'tristate'), field(3, 'integer')], { 2: 'no', 3: 5 }).short.map((c) => c.field.id)).toEqual([2, 3])
  })
  it('LV10 小数と日付は 2 行目にただの字(日付は YYYY/MM/DD)', () => {
    expect(rowCells([field(1, 'decimal'), field(2, 'date')], { 1: 1.25, 2: '2026-12-05' }).short.map((c) => [c.text, c.look])).toEqual([
      ['1.25', 'plain'],
      ['2026/12/05', 'plain'],
    ])
  })
  it('LV9 2 行目は 3 つ・3 行目は 2 つまで(後ろの列は出さない)', () => {
    const cols = [field(1, 'text'), field(2, 'integer'), field(3, 'text'), field(4, 'integer'), field(5, 'integer'), field(6, 'integer'), field(7, 'text')]
    const { short, text } = rowCells(cols, { 1: 'a', 2: 1, 3: 'b', 4: 2, 5: 3, 6: 4, 7: 'c' })
    expect(short.map((c) => c.field.id)).toEqual([2, 4, 5])
    expect(text.map((c) => c.field.id)).toEqual([1, 3])
  })
})

describe('toPages(表 LP の分け方)', () => {
  it('LP4 LP5 10 件ずつに分ける(10 件までは 1 ページ・端数は最後のページ・行が無ければページも無い)', () => {
    expect(toPages(Array.from({ length: 10 }, (_, i) => i)).map((p) => p.length)).toEqual([10])
    expect(toPages(Array.from({ length: 21 }, (_, i) => i)).map((p) => p.length)).toEqual([10, 10, 1])
    expect(toPages([])).toEqual([])
  })
})

describe('表 LH rowHeight', () => {
  it('LH1 使える高さの 10 分の 1(切り捨て)', () => {
    expect(rowHeight(745)).toBe(74)
    expect(rowHeight(640)).toBe(64)
  })
  it('LH2 10 分の 1 が 64 未満なら 64', () => {
    expect(rowHeight(639)).toBe(64)
    expect(rowHeight(500)).toBe(64)
  })
})
