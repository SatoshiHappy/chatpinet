import { describe, expect, it } from 'vitest'
import { menuGroups } from './menu'

const m = (id: number, category: string, sortOrder: number, archived = false) => ({ id, label: `m${id}`, category, sortOrder, archived })

describe('menuGroups', () => {
  it('VS1 有効なモジュールをカテゴリごとに並びの順で出す', () => {
    const groups = menuGroups([m(1, '娯楽', 2), m(2, '金融', 1), m(3, '娯楽', 0), m(4, '', 3)], [])
    expect(groups.map((g) => [g.category, g.modules.map((x) => x.id)])).toEqual([
      ['娯楽', [3, 1]],
      ['金融', [2]],
      ['', [4]],
    ])
  })
  it('VS2 廃止したモジュールと VS9 非表示のモジュールを出さない(空になったカテゴリも出さない)', () => {
    const groups = menuGroups([m(1, '娯楽', 0, true), m(2, '金融', 1), m(3, '生活', 2)], [3])
    expect(groups.map((g) => [g.category, g.modules.map((x) => x.id)])).toEqual([['金融', [2]]])
  })
})
