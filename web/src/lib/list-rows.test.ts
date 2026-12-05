import { describe, expect, it } from 'vitest'
import { rowCells, rowHeight, toPages } from './list-rows'
import type { Field } from './vals'

const field = (id: number, type: string, more: Partial<Field> = {}): Field => ({
  id,
  name: `f${id}`,
  label: `F${id}`,
  description: '',
  type,
  config: {},
  blockId: null,
  sortOrder: 0,
  listOrder: id,
  archived: false,
  options: [],
  ...more,
})

describe('rowCells', () => {
  it('短い値(選択肢・はい/いいえ・評価・数)は 3 つまで、テキストは 2 つまで。順は列の順のまま型で振り分ける', () => {
    const cols = [field(1, 'text'), field(2, 'enum', { options: [{ id: 9, label: '東京', sortOrder: 0, archived: false }] }), field(3, 'tristate'), field(4, 'text'), field(5, 'rating'), field(6, 'integer'), field(7, 'text')]
    const { short, text } = rowCells(cols, { 1: 'a', 2: 9, 3: 'yes', 4: 'b', 5: 4, 6: 12, 7: 'c' })
    expect(short.map((c) => [c.field.id, c.text, c.look])).toEqual([
      [2, '東京', 'option'],
      [3, 'あり', 'yes'],
      [5, '★★★★☆', 'stars'],
    ])
    expect(text.map((c) => c.text)).toEqual(['a', 'b'])
  })
  it('値の無い列は飛ばし、後ろの列で埋める。いいえは no、不明はただの字', () => {
    const cols = [field(1, 'tristate'), field(2, 'tristate'), field(3, 'integer')]
    const { short } = rowCells(cols, { 2: 'no', 3: 0 })
    expect(short.map((c) => c.look)).toEqual(['no', 'plain'])
    expect(rowCells([field(1, 'tristate')], { 1: 'unknown' }).short[0]).toMatchObject({ text: '不明', look: 'plain' })
  })
})

describe('toPages と rowHeight', () => {
  it('10 件ずつに分ける(端数は最後のページ。行が無ければページも無い)', () => {
    expect(toPages(Array.from({ length: 21 }, (_, i) => i)).map((p) => p.length)).toEqual([10, 10, 1])
    expect(toPages([])).toEqual([])
  })
  it('行の高さは使える高さの 10 分の 1(切り捨て)。64 より低くしない', () => {
    expect(rowHeight(745)).toBe(74)
    expect(rowHeight(500)).toBe(64)
  })
})
