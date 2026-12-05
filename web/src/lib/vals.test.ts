import { describe, expect, it } from 'vitest'
import { field } from './field.fixture'
import { blockGroups, bodyOf, displayValue, formValues, columnValues, listColumns, valOf, widgetColumns, withTag } from './vals'

describe('小数(VL22・VL23 の画面の分)', () => {
  it('入力欄と表示は指数を使わない字。15 桁を超える字と数でない字は字のまま送り、サーバーが断る', () => {
    const f = field(1, 'decimal')
    expect(formValues([f], { vals: { 1: 1e-7 }, notes: {}, refs: [] }).inputs).toEqual({ 1: '0.0000001' })
    expect(displayValue(f, 123456789.012345)).toBe('123456789.012345')
    expect(valOf(f, ' -0.5 ')).toBe(-0.5)
    expect(valOf(f, '0.0000001')).toBe(1e-7)
    expect(valOf(f, '1.0000000000000001')).toBe('1.0000000000000001')
    expect(valOf(f, '1e3')).toBe('1e3')
  })
  it('範囲の外・Infinity になる字・0 でない字が 0 になる字は字のまま送る(数にすると JSON で null = 値が消える)', () => {
    const f = field(1, 'decimal')
    expect(valOf(f, '999999999999999')).toBe(999999999999999)
    expect(valOf(f, '1000000000000000')).toBe('1000000000000000')
    expect(valOf(f, '1' + '0'.repeat(309))).toBe('1' + '0'.repeat(309))
    expect(valOf(f, '0.' + '0'.repeat(323) + '1')).toBe('0.' + '0'.repeat(323) + '1')
    expect(valOf(f, '0.000')).toBe(0)
  })
})

describe('valOf', () => {
  it('空と空白だけは null(キーを消す)、文字はそのまま(前後の空白を残す)', () => {
    expect(valOf(field(1, 'text'), '')).toBeNull()
    expect(valOf(field(1, 'text'), '  ')).toBeNull()
    expect(valOf(field(1, 'text'), ' x ')).toBe(' x ')
  })
  it('整数・評価・選択肢は数にする。整数に読めない文字はそのまま送る(サーバーが断る)', () => {
    expect(valOf(field(1, 'integer'), ' -12 ')).toBe(-12)
    expect(valOf(field(1, 'integer'), '1.5')).toBe('1.5')
    // 安全な整数の外(丸まる・Infinity が JSON で null になり値が消える)は字のまま送る(VL4)
    expect(valOf(field(1, 'integer'), '9007199254740991')).toBe(9007199254740991)
    expect(valOf(field(1, 'integer'), '9007199254740992')).toBe('9007199254740992')
    expect(valOf(field(1, 'integer'), '1' + '0'.repeat(309))).toBe('1' + '0'.repeat(309))
    expect(valOf(field(1, 'rating'), '3')).toBe(3)
    expect(valOf(field(1, 'enum'), '7')).toBe(7)
    expect(valOf(field(1, 'tristate'), 'unknown')).toBe('unknown')
  })
  it('配列(複数の選択肢・関連)はそのまま(空の配列はサーバーがキーを消す)', () => {
    expect(valOf(field(1, 'enum', { config: { multiple: true } }), [])).toEqual([])
  })
})

describe('formValues と bodyOf', () => {
  const fields = [
    field(1, 'text'),
    field(2, 'tristate'),
    field(3, 'text', { archived: true }),
    field(4, 'integer'),
    field(5, 'relation', { config: { targetModuleId: 9, multiple: true } }),
    field(6, 'relation', { config: { targetModuleId: 9, multiple: false }, archived: true }),
    field(7, 'enum', { config: { multiple: true } }),
  ]
  const editing = fields.filter((f) => !f.archived)
  const stored = {
    vals: { '1': 'a', '2': 'yes', '3': '古い', '4': 0, '7': [11, 12] },
    notes: { '1': '出所', '3': '古い補足' },
    refs: [
      { fieldId: 5, recordId: 100 },
      { fieldId: 5, recordId: 101 },
      { fieldId: 6, recordId: 200 },
    ],
  }
  it('有効なフィールドは入力欄に、廃止したフィールドの値・補足・関連は keep に分ける(値を消さない = VS4)', () => {
    expect(formValues(editing, stored)).toEqual({
      inputs: { '1': 'a', '2': 'yes', '4': '0', '5': [100, 101], '7': [11, 12] },
      notes: { '1': '出所' },
      keep: { vals: { '3': '古い' }, notes: { '3': '古い補足' }, refs: { '6': [200] } },
    })
  })
  it('そのまま保存すると元と同じ vals・notes・refs を送る(関連は refs に、空は null)', () => {
    const form = formValues(editing, stored)
    expect(bodyOf(editing, form)).toEqual({
      vals: { '1': 'a', '2': 'yes', '3': '古い', '4': 0, '7': [11, 12] },
      notes: { '1': '出所', '3': '古い補足' },
      refs: { '5': [100, 101], '6': [200] },
    })
  })
  it('新しく作るときは全部の入力欄が空(null を送ってキーを作らない)', () => {
    const form = formValues(editing, { vals: {}, notes: {}, refs: [] })
    expect(bodyOf(editing, form).vals).toEqual({ '1': null, '2': null, '4': null, '7': [] })
    expect(bodyOf(editing, form).refs).toEqual({ '5': [] })
  })
})

describe('displayValue', () => {
  it('型ごとの表示(評価は星・三値は言葉・選択肢はラベルで廃止は添える)', () => {
    expect(displayValue(field(1, 'rating'), 3)).toBe('★★★☆☆')
    expect(displayValue(field(1, 'tristate'), 'no')).toBe('なし')
    const options = [
      { id: 1, label: '赤', sortOrder: 0, archived: false },
      { id: 2, label: '青', sortOrder: 1, archived: true },
    ]
    expect(displayValue(field(1, 'enum', { options }), 2)).toBe('青(廃止)')
    expect(displayValue(field(1, 'enum', { options, config: { multiple: true } }), [1, 2])).toBe('赤、青(廃止)')
    expect(displayValue(field(1, 'integer'), -5)).toBe('-5')
  })
})

describe('blockGroups と listColumns', () => {
  it('ブロックの外を先に、ブロックは並び順で。フィールドが無いブロックは出さない', () => {
    const fs = [field(1, 'text', { blockId: 20, sortOrder: 2 }), field(2, 'text', { sortOrder: 5 }), field(3, 'text', { blockId: 20, sortOrder: 1 })]
    const blocks = [
      { id: 20, name: 'B', sortOrder: 2 },
      { id: 10, name: 'A', sortOrder: 1 },
    ]
    expect(blockGroups(fs, blocks).map((g) => [g.block?.name ?? null, g.fields.map((f) => f.id)])).toEqual([
      [null, [2]],
      ['B', [3, 1]],
    ])
  })
  it('一覧の列は有効で list_order のあるものを list_order の順に', () => {
    const fs = [field(1, 'text', { listOrder: 2 }), field(2, 'text'), field(3, 'text', { listOrder: 1 }), field(4, 'text', { listOrder: 0, archived: true })]
    expect(listColumns(fs).map((f) => f.id)).toEqual([3, 1])
  })
})

describe('withTag', () => {
  it('前後の空白を除いて足す。空と同じ名前は足さない', () => {
    expect(withTag(['a'], ' b ')).toEqual(['a', 'b'])
    expect(withTag(['a'], 'a')).toEqual(['a'])
    expect(withTag(['a'], '  ')).toEqual(['a'])
  })
})

describe('widgetColumns と columnValues(ホームのウィジェットの行の値)', () => {
  it('一覧の列の先頭 5 つの値だけを並べ、値の無い列は飛ばす', () => {
    const fs = [1, 2, 3, 4, 5, 6].map((id) => field(id, 'text', { listOrder: id }))
    expect(columnValues(widgetColumns(fs), { '1': 'a', '3': 'c', '5': 'e', '6': 'f' }).map((v) => v.text)).toEqual(['a', 'c', 'e'])
  })
})
