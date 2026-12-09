// 実行時のビューの親の画面(見た目.md の「画面: ビュー」の表 VT・VO・VN・VF)
import { describe, expect, it } from 'vitest'
import { clearOpenFlag, setOpenFlag, OPEN_VIEW_KEY, takeOpenFlag, viewNotes, viewScreen, viewTabs, type ViewSummary } from './views'

const view = (over: Partial<ViewSummary>): ViewSummary => ({
  id: 1,
  moduleId: 5,
  name: '選考ボード',
  archived: false,
  version: 1,
  bridgeVersion: 1,
  outdated: false,
  archivedAliases: [],
  undeclaredFieldCount: 0,
  updatedAt: '2026-12-09T00:00:00.000Z',
  ...over,
})

// API の並び(モジュール・名前の順)。ほかのモジュールのビューと廃止したビューを混ぜる
const views = [view({ id: 1, name: '選考ボード' }), view({ id: 2, name: '要点' }), view({ id: 3, name: '古い', archived: true }), view({ id: 4, moduleId: 6, name: 'ほか' })]

describe('表 VT viewTabs', () => {
  it('VT1 一覧の画面で、そのモジュールの廃止していないビューが無ければ出さない', () => {
    expect(viewTabs(views, 7, null)).toEqual([])
    expect(viewTabs([view({ id: 3, archived: true })], 5, null)).toEqual([])
  })
  it('VT2 一覧の画面では「一覧」を選び、ビューの名前を並べる(廃止・ほかのモジュールを除く)', () => {
    expect(viewTabs(views, 5, null)).toEqual([
      { viewId: null, label: '一覧', selected: true },
      { viewId: 1, label: '選考ボード', selected: false },
      { viewId: 2, label: '要点', selected: false },
    ])
  })
  it('VT3 ビューの画面では開いたビューを選ぶ', () => {
    expect(viewTabs(views, 5, 2).map((t) => t.selected)).toEqual([false, false, true])
  })
  it('VT4 開いたビューが無い・廃止・ほかのモジュールなら、どれも選ばない(0 でも「一覧」は出す)', () => {
    for (const open of [3, 4, 99]) expect(viewTabs(views, 5, open).map((t) => t.selected)).toEqual([false, false, false])
    expect(viewTabs(views, 7, 4)).toEqual([{ viewId: null, label: '一覧', selected: false }])
  })
})

describe('表 VO viewScreen', () => {
  it('VO1 VO2 読み込み中・読めない', () => {
    expect(viewScreen(undefined, false, 5, 1)).toEqual({ kind: 'loading' })
    expect(viewScreen(undefined, true, 5, 1)).toEqual({ kind: 'error' })
  })
  it('VO3 そのモジュールの廃止していないビューに無ければ missing', () => {
    for (const id of [3, 4, 99]) expect(viewScreen(views, false, 5, id)).toEqual({ kind: 'missing' })
  })
  it('VO4 作り直しが要るビューは枠を出さない', () => {
    const old = view({ id: 8, outdated: true })
    expect(viewScreen([old], false, 5, 8)).toEqual({ kind: 'outdated', view: old })
  })
  it('VO5 描けるビューは枠を出す', () => {
    expect(viewScreen(views, false, 5, 2)).toEqual({ kind: 'open', view: views[1] })
  })
})

describe('表 VN viewNotes', () => {
  it('VN1 渡していない項目も廃止した項目も 0 なら出さない', () => {
    expect(viewNotes({ undeclaredFieldCount: 0, archivedAliases: [] })).toEqual([])
  })
  it('VN2 渡していない項目の数', () => {
    expect(viewNotes({ undeclaredFieldCount: 1, archivedAliases: [] })).toEqual(['このビューに渡していない項目が 1 個あります'])
  })
  it('VN3 廃止した項目の数', () => {
    expect(viewNotes({ undeclaredFieldCount: 0, archivedAliases: ['a', 'b'] })).toEqual(['廃止した項目を 2 個使っています(その項目は出ません)'])
  })
  it('VN4 両方なら 2 行', () => {
    expect(viewNotes({ undeclaredFieldCount: 14, archivedAliases: ['a'] })).toEqual(['このビューに渡していない項目が 14 個あります', '廃止した項目を 1 個使っています(その項目は出ません)'])
  })
})

describe('表 VF 開いたまま固まったときのフラグ', () => {
  const store = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }
  }
  it('VF1 VF2 枠を出すと付け、離れると消す', () => {
    const s = store()
    setOpenFlag(s, { viewId: 3, name: '選考ボード' })
    expect(JSON.parse(s.m.get(OPEN_VIEW_KEY)!)).toEqual({ viewId: 3, name: '選考ボード' })
    clearOpenFlag(s)
    expect(s.m.has(OPEN_VIEW_KEY)).toBe(false)
  })
  it('VF3 アプリを開いたときフラグがあれば返して消す', () => {
    const s = store()
    setOpenFlag(s, { viewId: 3, name: '選考ボード' })
    expect(takeOpenFlag(s)).toEqual({ viewId: 3, name: '選考ボード' })
    expect(s.m.has(OPEN_VIEW_KEY)).toBe(false)
  })
  it('VF4 フラグが無い・形が崩れていれば null(崩れたフラグも消す)', () => {
    const s = store()
    expect(takeOpenFlag(s)).toBeNull()
    for (const raw of ['{', '1', 'null', '{"viewId":"3","name":"x"}', '{"viewId":3}']) {
      s.setItem(OPEN_VIEW_KEY, raw)
      expect(takeOpenFlag(s)).toBeNull()
      expect(s.m.has(OPEN_VIEW_KEY)).toBe(false)
    }
  })
})
