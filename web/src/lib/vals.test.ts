import { describe, expect, it } from 'vitest'
import { valsFromInputs } from './vals'

describe('valsFromInputs', () => {
  it('空と空白だけは null(キーを消す)、ほかはそのまま', () => {
    expect(valsFromInputs([1, 2, 3, 4], { '1': 'あ', '2': '', '3': '  ' })).toEqual({ '1': 'あ', '2': null, '3': null, '4': null })
  })
  it('前後の空白は残す(本文の一部として扱う)', () => {
    expect(valsFromInputs([1], { '1': ' x ' })).toEqual({ '1': ' x ' })
  })
})
