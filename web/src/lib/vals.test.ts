import { describe, expect, it } from 'vitest'
import { splitVals, valsFromInputs } from './vals'

describe('valsFromInputs', () => {
  it('空と空白だけは null(キーを消す)、ほかはそのまま', () => {
    expect(valsFromInputs([1, 2, 3, 4], { '1': 'あ', '2': '', '3': '  ' })).toEqual({ '1': 'あ', '2': null, '3': null, '4': null })
  })
  it('前後の空白は残す(本文の一部として扱う)', () => {
    expect(valsFromInputs([1], { '1': ' x ' })).toEqual({ '1': ' x ' })
  })
})

describe('splitVals', () => {
  const fields = [
    { id: 1, type: 'text', archived: false },
    { id: 2, type: 'tristate', archived: false },
    { id: 3, type: 'text', archived: true },
    { id: 4, type: 'integer', archived: false },
  ]
  it('入力欄を持つ型の値だけを inputs に、ほか(文字列の tristate・廃止したフィールド・数)は keep に分ける', () => {
    expect(splitVals(fields, { '1': 'a', '2': 'yes', '3': '古い', '4': 0, '9': 'x' }, (t) => t === 'text')).toEqual({
      inputs: { '1': 'a' },
      keep: { '2': 'yes', '3': '古い', '4': 0, '9': 'x' },
    })
  })
})
