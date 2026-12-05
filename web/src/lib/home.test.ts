import { describe, expect, it } from 'vitest'
import { homeWidgets, moveTo, sortOrderPatches } from './home'

const s = (id: number, moduleId: number | null, showOnHome = true) => ({ id, moduleId, showOnHome, sortOrder: id })
const modules = [
  { id: 1, archived: false },
  { id: 2, archived: true },
  { id: 3, archived: false },
]

describe('homeWidgets(テーブル VS のホームの列)', () => {
  it('VS1 有効なモジュールの保存条件と横断の保存条件を、ホームに出すものだけ並びのまま出す', () => {
    expect(homeWidgets([s(10, 1), s(11, null), s(12, 1, false)], modules, []).map((w) => [w.saved.id, w.module?.id ?? null])).toEqual([
      [10, 1],
      [11, null],
    ])
  })
  it('VS2 廃止したモジュールのウィジェットを出さない', () => {
    expect(homeWidgets([s(10, 2)], modules, []).map((w) => w.saved.id)).toEqual([])
  })
  it('VS9 非表示のモジュールのウィジェットを出さない(横断のウィジェットは出す。そのレコードを除くのは API = QS5)', () => {
    expect(homeWidgets([s(10, 3), s(11, null), s(12, 1)], modules, [3]).map((w) => w.saved.id)).toEqual([11, 12])
  })
  it('モジュールが一覧に無い保存条件は出さない(起きない。保存条件はモジュールを外部キーで指す)', () => {
    expect(homeWidgets([s(10, 99)], modules, []).map((w) => w.saved.id)).toEqual([])
  })
})

describe('moveTo', () => {
  it('前へ・後ろへ動かし、範囲の外は端で止める', () => {
    expect(moveTo(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
    expect(moveTo(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moveTo(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(moveTo(['a', 'b', 'c'], 1, 9)).toEqual(['a', 'c', 'b'])
  })
})

describe('sortOrderPatches', () => {
  const all = [
    { id: 1, sortOrder: 10 },
    { id: 2, sortOrder: 20 },
    { id: 3, sortOrder: 30 },
    { id: 4, sortOrder: 40 },
  ]
  it('ホームに出ているものの席(今の番号)を新しい順に配り直し、変わるものだけを直す', () => {
    // ホームに出ているのは 1・3・4(2 は出ていない)。4 を先頭へ
    expect(sortOrderPatches(all, [4, 1, 3])).toEqual([
      { id: 4, sortOrder: 10 },
      { id: 1, sortOrder: 30 },
      { id: 3, sortOrder: 40 },
    ])
    // 隣どうしを入れ替えるときは 2 つだけ
    expect(sortOrderPatches(all, [3, 1, 4])).toEqual([
      { id: 3, sortOrder: 10 },
      { id: 1, sortOrder: 30 },
    ])
  })
  it('番号が重なっているときは、全部を 0 からの番号に直す', () => {
    const dup = [
      { id: 1, sortOrder: 0 },
      { id: 2, sortOrder: 0 },
      { id: 3, sortOrder: 5 },
    ]
    // 2 は 0 のまま(変わらないので直さない)
    expect(sortOrderPatches(dup, [2, 1, 3])).toEqual([
      { id: 1, sortOrder: 1 },
      { id: 3, sortOrder: 2 },
    ])
  })
  it('並べ替えの間に消えた保存条件は飛ばす', () => {
    expect(sortOrderPatches(all, [4, 9, 1])).toEqual([
      { id: 4, sortOrder: 10 },
      { id: 1, sortOrder: 40 },
    ])
  })
  it('動かさなければ何も直さない', () => {
    expect(sortOrderPatches(all, [1, 3, 4])).toEqual([])
  })
})
