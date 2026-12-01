import { describe, expect, it } from 'vitest'
import { moved } from './order'

const items = (...orders: number[]) => orders.map((sortOrder, i) => ({ id: i + 10, sortOrder }))

describe('moved', () => {
  it('隣と入れ替え、変わった物だけを返す', () => {
    expect(moved(items(1, 2, 3), 1, -1)).toEqual([
      { id: 11, sortOrder: 1 },
      { id: 10, sortOrder: 2 },
    ])
    expect(moved(items(1, 2, 3), 1, 1)).toEqual([
      { id: 12, sortOrder: 2 },
      { id: 11, sortOrder: 3 },
    ])
  })
  it('端を越えるなら何もしない', () => {
    expect(moved(items(1, 2), 0, -1)).toEqual([])
    expect(moved(items(1, 2), 1, 1)).toEqual([])
  })
  it('同じ値・飛んだ値の並びは 1 から振り直す', () => {
    expect(moved(items(0, 0, 0), 2, -1)).toEqual([
      { id: 10, sortOrder: 1 },
      { id: 12, sortOrder: 2 },
      { id: 11, sortOrder: 3 },
    ])
    expect(moved(items(-5, 7), 1, -1)).toEqual([
      { id: 11, sortOrder: 1 },
      { id: 10, sortOrder: 2 },
    ])
  })
})
