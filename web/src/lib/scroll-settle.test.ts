import { describe, expect, test } from 'vitest'
import { pagesInView } from './scroll-settle'

describe('pagesInView', () => {
  test('止まっていれば 1 枚', () => {
    expect(pagesInView(0, 390, 3)).toEqual([0])
    expect(pagesInView(390, 390, 3)).toEqual([1])
  })
  test('止まった位置からのずれが 1px 未満なら 1 枚(境界 1px とその両側。幅によらない)', () => {
    expect(pagesInView(390.5, 390, 3)).toEqual([1])
    expect(pagesInView(389.5, 390, 3)).toEqual([1])
    expect(pagesInView(391, 390, 3)).toEqual([1, 2])
    expect(pagesInView(389, 390, 3)).toEqual([0, 1])
    expect(pagesInView(1.5, 1200, 3)).toEqual([0, 1])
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
