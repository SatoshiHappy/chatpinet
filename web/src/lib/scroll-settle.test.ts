import { describe, expect, test } from 'vitest'
import { pagesInView } from './scroll-settle'

/** 幅 w の板 n 枚を、帯を left だけ送った位置で並べる */
const panes = (n: number, w: number, left: number) => Array.from({ length: n }, (_, i) => ({ left: i * w - left, right: (i + 1) * w - left }))

describe('pagesInView', () => {
  test('止まっていれば 1 枚', () => {
    expect(pagesInView(panes(3, 390, 0), 390)).toEqual([0])
    expect(pagesInView(panes(3, 390, 390), 390)).toEqual([1])
  })
  test('見える幅が 1px 未満の板は数えない(境界 1px とその両側)', () => {
    expect(pagesInView(panes(3, 390, 390.5), 390)).toEqual([1])
    expect(pagesInView(panes(3, 390, 389.5), 390)).toEqual([1])
    expect(pagesInView(panes(3, 390, 391), 390)).toEqual([1, 2])
    expect(pagesInView(panes(3, 390, 389), 390)).toEqual([0, 1])
  })
  test('板の幅が小数でも、後ろの板で止まっていれば 1 枚(幅の丸めのずれを溜めない)', () => {
    expect(pagesInView(panes(5, 390.4, 390.4 * 3), 390.4)).toEqual([3])
  })
  test('送っている途中なら隣り合う 2 枚。板が無ければ空', () => {
    expect(pagesInView(panes(3, 390, 195), 390)).toEqual([0, 1])
    expect(pagesInView([], 390)).toEqual([])
  })
})
