// 見た目.md の表 LV(既定の行の形)・表 RV(書いた行の形)・表 LH(行の高さ)と、9 件ずつのページ(表 LP の LP4・LP5 の分け方)
import { describe, expect, it } from 'vitest'
import { field } from './field.fixture'
import { rowCells, rowFields, rowHeight, rowLines, toPages, type Cell } from './list-rows'
import type { RowLayout } from '../../shared/row-layout'

const option = { id: 9, label: '東京', color: null, sortOrder: 0, archived: false }
const look = (c: Cell) => [c.key, c.text, c.look]

describe('表 LV rowCells(既定の行の形。項目名を出す)', () => {
  it('LV1 LV2 LV5 LV6 短い値(選択肢 = 札・あり = 緑の札・評価 = 星・数 = 字)は 2 行目。順は列の順', () => {
    const cols = [field(1, 'enum', { options: [option] }), field(2, 'tristate'), field(3, 'rating'), field(4, 'integer')]
    expect(rowCells(cols, { 1: 9, 2: 'yes', 3: 4 }).short.map(look)).toEqual([
      ['1', '東京', 'option'],
      ['2', 'あり', 'yes'],
      ['3', '★★★★☆', 'stars'],
    ])
    expect(rowCells([field(4, 'integer', { label: '人数' })], { 4: 0 }).short[0]).toMatchObject({ caption: '人数', text: '0', look: 'number', unit: null })
  })
  it('LV1 選択肢の札は選択肢の色(無ければ null = モジュールの色)。複数は選んだ順に 1 つずつ', () => {
    const colored = field(1, 'enum', { options: [option, { ...option, id: 10, label: 'A軸', color: 'blue' }] })
    expect(rowCells([colored], { 1: 10 }).short[0]?.badges).toEqual([{ text: 'A軸', color: 'blue' }])
    expect(rowCells([colored], { 1: 9 }).short[0]?.badges).toEqual([{ text: '東京', color: null }])
    const multi = { ...colored, config: { multiple: true } }
    expect(rowCells([multi], { 1: [10, 9] }).short[0]).toMatchObject({ text: 'A軸、東京', badges: [{ text: 'A軸', color: 'blue' }, { text: '東京', color: null }] })
  })
  it('LV6 数は桁区切りで、単位を添える', () => {
    expect(rowCells([field(1, 'integer', { unit: '円' })], { 1: 12000 }).short[0]).toMatchObject({ text: '12,000', unit: '円' })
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
    expect(rowCells([field(1, 'tristate'), field(2, 'tristate'), field(3, 'integer')], { 2: 'no', 3: 5 }).short.map((c) => c.key)).toEqual(['2', '3'])
  })
  it('LV10 小数と日付は 2 行目にただの字(日付は YYYY/MM/DD)', () => {
    expect(rowCells([field(1, 'decimal'), field(2, 'date')], { 1: 1.25, 2: '2026-12-05' }).short.map((c) => [c.text, c.look])).toEqual([
      ['1.25', 'number'],
      ['2026/12/05', 'plain'],
    ])
  })
  it('LV9 2 行目は 3 つ・3 行目は 2 つまで(後ろの列は出さない)', () => {
    const cols = [field(1, 'text'), field(2, 'integer'), field(3, 'text'), field(4, 'integer'), field(5, 'integer'), field(6, 'integer'), field(7, 'text')]
    const { short, text } = rowCells(cols, { 1: 'a', 2: 1, 3: 'b', 4: 2, 5: 3, 6: 4, 7: 'c' })
    expect(short.map((c) => c.key)).toEqual(['2', '4', '5'])
    expect(text.map((c) => c.key)).toEqual(['1', '3'])
  })
  it('行の形が無ければ rowLines は表 LV の 2 行目と 3 行目(一覧の列 = list_order のあるもの)', () => {
    const fields = [field(1, 'integer', { listOrder: 1 }), field(2, 'text', { listOrder: 2 }), field(3, 'integer')]
    expect(rowLines({ fields, rowLayout: null }, { 1: 1, 2: 'a', 3: 3 }).map((line) => line.map((c) => [c.key, c.caption]))).toEqual([[['1', 'F1']], [['2', 'F2']]])
  })
})

describe('表 RV rowLines(書いた行の形。項目名を出さない)', () => {
  const axis = field(1, 'enum', { options: [{ ...option, id: 11, label: 'A軸公共', color: 'blue' }, { ...option, id: 12, label: 'その他' }] })
  const priority = field(2, 'rating')
  const listed = field(3, 'tristate', { label: '上場企業', shortLabel: '上場' })
  const subsidiary = field(4, 'tristate', { label: '大手子会社' })
  const lo = field(5, 'integer', { unit: '万円' })
  const hi = field(6, 'integer', { unit: '万円' })
  const day = field(7, 'date')
  const note = field(8, 'text')
  const rate = field(9, 'decimal', { unit: '倍' })
  const fields = [axis, priority, listed, subsidiary, lo, hi, day, note, rate]
  const lines = (layout: RowLayout, vals: Record<string, unknown>, fs = fields) => rowLines({ fields: fs, rowLayout: layout }, vals)
  const one = (item: RowLayout['lines'][number][number], vals: Record<string, unknown>, fs = fields) => lines({ lines: [[item]] }, vals, fs)[0]?.[0]

  it('段と順は行の形のまま・項目名は出さない', () => {
    const got = lines({ lines: [[{ field: 2 }, { field: 1 }], [{ range: [5, 6] }, { field: 3 }]] }, { 1: 11, 2: 4, 3: 'yes', 5: 680, 6: 900 })
    expect(got.map((line) => line.map(look))).toEqual([
      [
        ['2', '★★★★☆', 'stars'],
        ['1', 'A軸公共', 'option'],
      ],
      [
        ['5-6', '680〜900', 'number'],
        ['3', '◯上場', 'yes'],
      ],
    ])
    expect(got.flat().every((c) => c.caption === null)).toBe(true)
  })
  it('RV1 値の無い項目と廃止したフィールドは出さない(段が空なら空の配列)', () => {
    expect(lines({ lines: [[{ field: 2 }], [{ field: 8 }]] }, { 8: 'x' })[0]).toEqual([])
    expect(one({ field: 8 }, { 8: 'x' }, [{ ...note, archived: true }])).toBeUndefined()
  })
  it('RV2 選択肢は選択肢の色のバッジ(色が無ければ null = モジュールの色。複数は選んだ順に 1 つずつ・廃止は添える)', () => {
    expect(one({ field: 1 }, { 1: 11 })).toMatchObject({ text: 'A軸公共', look: 'option', badges: [{ text: 'A軸公共', color: 'blue' }] })
    expect(one({ field: 1 }, { 1: 12 })).toMatchObject({ badges: [{ text: 'その他', color: null }] })
    const multi = { ...axis, config: { multiple: true }, options: [axis.options[0]!, { ...axis.options[1]!, archived: true }] }
    expect(one({ field: 1 }, { 1: [12, 11] }, [multi])?.badges).toEqual([
      { text: 'その他(廃止)', color: null },
      { text: 'A軸公共', color: 'blue' },
    ])
  })
  it('RV3 評価は星', () => {
    expect(one({ field: 2 }, { 2: 2 })).toMatchObject({ text: '★★☆☆☆', look: 'stars' })
  })
  it('RV4 RV5 RV6 あり・なし・不明は ◯✕? と短い名前(無ければ label)', () => {
    expect(one({ field: 3 }, { 3: 'yes' })).toMatchObject({ text: '◯上場', look: 'yes', badges: null })
    expect(one({ field: 3 }, { 3: 'no' })).toMatchObject({ text: '✕上場', look: 'option', badges: [{ text: '✕上場', color: 'gray' }] })
    expect(one({ field: 4 }, { 4: 'unknown' })).toMatchObject({ text: '?大手子会社', look: 'option', badges: [{ text: '?大手子会社', color: 'yellow' }] })
  })
  it('RV7 数は桁区切りと単位', () => {
    expect(one({ field: 5 }, { 5: 1200 })).toMatchObject({ text: '1,200', look: 'number', unit: '万円' })
    expect(one({ field: 9 }, { 9: 12.5 })).toMatchObject({ text: '12.5', unit: '倍' })
  })
  it('RV8 RV9 日付は YYYY/MM/DD・テキストはただの字', () => {
    expect(one({ field: 7 }, { 7: '2026-12-09' })).toMatchObject({ text: '2026/12/09', look: 'plain' })
    expect(one({ field: 8 }, { 8: 'メモ' })).toMatchObject({ text: 'メモ', look: 'plain' })
  })
  it('RV10 範囲: 下限も上限もあれば「下限〜上限」。単位は同じか片方だけなら後ろに 1 つ、違えばそれぞれ', () => {
    expect(one({ range: [5, 6] }, { 5: 750, 6: 1000 })).toMatchObject({ text: '750〜1,000', unit: '万円' })
    const plain = field(6, 'integer')
    expect(one({ range: [5, 6] }, { 5: 1, 6: 2 }, [lo, plain])).toMatchObject({ text: '1〜2', unit: '万円' })
    const yen = field(6, 'integer', { unit: '円' })
    expect(one({ range: [5, 6] }, { 5: 1, 6: 2 }, [lo, yen])).toMatchObject({ text: '1万円〜2', unit: '円' })
  })
  it('RV11 RV12 範囲: 下限だけ「下限〜」・上限だけ「〜上限」(廃止した側は値が無いもの)', () => {
    expect(one({ range: [5, 6] }, { 5: 680 })).toMatchObject({ text: '680〜', unit: '万円' })
    expect(one({ range: [5, 6] }, { 6: 900 })).toMatchObject({ text: '〜900', unit: '万円' })
    expect(one({ range: [5, 6] }, { 5: 680, 6: 900 }, [lo, { ...hi, archived: true }])).toMatchObject({ text: '680〜' })
  })
  it('RV13 範囲: どちらも無ければ出さない', () => {
    expect(one({ range: [5, 6] }, {})).toBeUndefined()
  })
})

describe('rowFields(行に出すフィールド = 表 PK の PK1・テーブル RD の RD5 と同じ読み)', () => {
  const fs = [field(1, 'integer', { listOrder: 2 }), field(2, 'integer', { listOrder: 1 }), field(3, 'text'), field(4, 'text', { listOrder: 3, archived: true }), field(5, 'relation', { listOrder: 4 })]
  it('行の形が無ければ一覧の列(list_order の順・廃止と関連を除く)', () => {
    expect(rowFields({ fields: fs, rowLayout: null }).map((f) => f.id)).toEqual([2, 1])
  })
  it('行の形があればその項目の順(範囲は下限・上限の 2 つ・廃止を除く)。list_order は効かない', () => {
    expect(rowFields({ fields: fs, rowLayout: { lines: [[{ field: 3 }], [{ range: [1, 2] }, { field: 4 }]] } }).map((f) => f.id)).toEqual([3, 1, 2])
  })
})

describe('toPages(表 LP の分け方)', () => {
  it('LP4 LP5 9 件ずつに分ける(9 件までは 1 ページ・端数は最後のページ・行が無ければページも無い)', () => {
    expect(toPages(Array.from({ length: 9 }, (_, i) => i)).map((p) => p.length)).toEqual([9])
    expect(toPages(Array.from({ length: 10 }, (_, i) => i)).map((p) => p.length)).toEqual([9, 1])
    expect(toPages(Array.from({ length: 19 }, (_, i) => i)).map((p) => p.length)).toEqual([9, 9, 1])
    expect(toPages([])).toEqual([])
  })
})

describe('表 LH rowHeight', () => {
  it('LH1 使える高さの 9 分の 1(切り捨て)', () => {
    expect(rowHeight(745)).toBe(82)
    expect(rowHeight(576)).toBe(64)
    expect(rowHeight(585)).toBe(65)
  })
  it('LH2 9 分の 1 が 64 未満なら 64', () => {
    expect(rowHeight(575)).toBe(64)
    expect(rowHeight(500)).toBe(64)
  })
})
