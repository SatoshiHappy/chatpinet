import { describe, expect, test } from 'vitest'
import { pagesInView } from './scroll-settle'

describe('pagesInView', () => {
  test('止まっていれば 1 枚', () => {
    expect(pagesInView(0, 390, 3)).toEqual([0])
    expect(pagesInView(390, 390, 3)).toEqual([1])
  })
  test('小数の画素のずれは 1 枚に数える(境界 0.01 の内と外)', () => {
    expect(pagesInView(390.5, 390, 3)).toEqual([1])
    expect(pagesInView(390 - 3.8, 390, 3)).toEqual([1])
    expect(pagesInView(390 + 4.5, 390, 3)).toEqual([1, 2])
  })
  test('送っている途中なら隣り合う 2 枚', () => {
    expect(pagesInView(195, 390, 3)).toEqual([0, 1])
    expect(pagesInView(600, 390, 3)).toEqual([1, 2])
  })
  test('端より外(弾む動き)は端の 1 枚。板が無ければ空', () => {
    expect(pagesInView(-40, 390, 3)).toEqual([0])
    expect(pagesInView(900, 390, 3)).toEqual([2])
    expect(pagesInView(0, 390, 0)).toEqual([])
  })
})
