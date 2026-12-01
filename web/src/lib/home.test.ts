import { describe, expect, it } from 'vitest'
import { homeWidgets } from './home'

const s = (id: number, moduleId: number | null, showOnHome = true) => ({ id, moduleId, showOnHome })
const modules = [
  { id: 1, label: '有効', archived: false },
  { id: 2, label: '廃止', archived: true },
  { id: 3, label: '非表示', archived: false },
]

describe('homeWidgets(テーブル VS のホームの列)', () => {
  it('VS1 有効なモジュールの保存条件と横断の保存条件を、ホームに出すものだけ並びのまま出す', () => {
    expect(homeWidgets([s(10, 1), s(11, null), s(12, 1, false)], modules, []).map((w) => [w.id, w.moduleLabel])).toEqual([
      [10, '有効'],
      [11, null],
    ])
  })
  it('VS2 廃止したモジュールのウィジェットを出さない', () => {
    expect(homeWidgets([s(10, 2)], modules, []).map((w) => w.id)).toEqual([])
  })
  it('VS9 非表示のモジュールのウィジェットを出さない(横断のウィジェットは出す。そのレコードを除くのは API = QS5)', () => {
    expect(homeWidgets([s(10, 3), s(11, null), s(12, 1)], modules, [3]).map((w) => w.id)).toEqual([11, 12])
  })
  it('モジュールが一覧に無い保存条件は出さない(起きない。保存条件はモジュールを外部キーで指す)', () => {
    expect(homeWidgets([s(10, 99)], modules, []).map((w) => w.id)).toEqual([])
  })
})
