// 見た目.md の表 FL(一覧に当てる絞り込み)・表 SC(保存条件のチップ)
import { describe, expect, it } from 'vitest'
import { chipsOf, listModuleOf, queryOfState, showsSearch, stateOf } from './saved-filter'
import { savedSearch } from './saved-search.fixture'

const saved = (id: number, moduleId: number | null = 3) => savedSearch({ id, name: `条件${id}`, moduleId, showOnHome: false, sortOrder: id })
const f = JSON.stringify({ l: [{ op: 'text', value: 'a' }], s: null, d: 'desc' })

describe('表 FL stateOf', () => {
  it('FL1 ?f= も ?ss= も無ければ何も絞らない(モジュールの一覧は全部・横断は空の条件で探す)', () => {
    const state = stateOf({ f: null, ss: null, saved: undefined }, 3, 'open')
    expect(state).toEqual({ kind: 'none' })
    expect(queryOfState(state, 3)).toEqual({ moduleId: 3, condition: { op: 'and', children: [] }, sortDirection: 'desc', limit: 200 })
  })
  it('FL2 読める ?f= はその絞り込み(?ss= より先に見る)', () => {
    expect(stateOf({ f, ss: '1', saved: [saved(1)] }, 3, 'open')).toMatchObject({ kind: 'adhoc', filter: { leaves: [{ op: 'text', value: 'a' }] } })
  })
  it('FL3 読めない ?f= は読めない(?ss= があっても)。探さない', () => {
    const state = stateOf({ f: '{', ss: '1', saved: [saved(1)] }, 3, 'open')
    expect(state).toEqual({ kind: 'broken' })
    expect(queryOfState(state, 3)).toBeUndefined()
  })
  it('FL4 ?ss= で保存条件の一覧が読み込み中なら、まだ探さない', () => {
    const state = stateOf({ f: null, ss: '1', saved: undefined }, 3, 'open')
    expect(state).toEqual({ kind: 'loading' })
    expect(queryOfState(state, 3)).toBeUndefined()
  })
  it('FL5 その id が無い・別のモジュールのものは読めない', () => {
    expect(stateOf({ f: null, ss: '2', saved: [saved(1)] }, 3, 'open')).toEqual({ kind: 'broken' })
    expect(stateOf({ f: null, ss: '1', saved: [saved(1, 4)] }, 3, 'open')).toEqual({ kind: 'broken' })
    expect(stateOf({ f: null, ss: '1', saved: [saved(1)] }, null, 'open')).toEqual({ kind: 'broken' })
  })
  it('FL6 そのモジュールの保存条件はそれを当てる(先頭の 200 件)', () => {
    const state = stateOf({ f: null, ss: '1', saved: [saved(1, null)] }, null, 'open')
    expect(state).toEqual({ kind: 'on', saved: saved(1, null) })
    expect(queryOfState(state, null)).toMatchObject({ limit: 200 })
  })
  it('FL1 は一覧のモジュールの状態によらない(読み込み中・廃止でも何も絞らない)', () => {
    expect(stateOf({ f: null, ss: null, saved: undefined }, 3, 'loading')).toEqual({ kind: 'none' })
    expect(stateOf({ f: null, ss: null, saved: undefined }, 3, 'archived')).toEqual({ kind: 'none' })
  })
  it('FL7 ?f= か ?ss= があり、一覧のモジュールを読み込み中なら、まだ探さない', () => {
    for (const url of [{ f, ss: null }, { f: null, ss: '1' }]) {
      const state = stateOf({ ...url, saved: [saved(1)] }, 3, 'loading')
      expect(state).toEqual({ kind: 'loading' })
      expect(queryOfState(state, 3)).toBeUndefined()
    }
  })
  it('FL7 FL8 一覧のモジュールの状態: 定義を読むまで loading・廃止は archived・有効と、読めない・無いモジュールは open(一覧の読みが断りを出す)', () => {
    expect(listModuleOf({ isPending: true, module: undefined })).toBe('loading')
    expect(listModuleOf({ isPending: false, module: { archived: true } })).toBe('archived')
    expect(listModuleOf({ isPending: false, module: { archived: false } })).toBe('open')
    expect(listModuleOf({ isPending: false, module: undefined })).toBe('open')
    // 検索の箱とチップは open のときだけ
    expect([showsSearch('loading'), showsSearch('archived'), showsSearch('open')]).toEqual([false, false, true])
  })
  it('FL8 ?f= か ?ss= があり、一覧のモジュールが廃止なら何も絞らない(外す手が無いので = VS2)', () => {
    for (const url of [{ f, ss: null }, { f: '{', ss: null }, { f: null, ss: '1' }]) expect(stateOf({ ...url, saved: [saved(1)] }, 3, 'archived')).toEqual({ kind: 'none' })
  })
})

describe('表 SC chipsOf', () => {
  const list = (n: number) => Array.from({ length: n }, (_, i) => saved(i + 1))
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
  it('SC1 0 なら何も出さない', () => {
    expect(chipsOf([], null)).toEqual({ shown: [], more: false })
  })
  it('SC2 1〜30 は全部(「すべて」は出さない)', () => {
    expect(chipsOf(list(30), 30)).toEqual({ shown: list(30), more: false })
  })
  it('SC3 31 以上で、当てているものが無いか先頭の 30 の中なら、先頭の 30 と「すべて」', () => {
    expect(chipsOf(list(32), null).shown.map((s) => s.id)).toEqual(ids(30))
    expect(chipsOf(list(32), 3)).toMatchObject({ more: true })
    expect(chipsOf(list(32), 3).shown.map((s) => s.id)).toEqual(ids(30))
  })
  it('SC4 31 以上で、当てているものが先頭の 30 の外なら、先頭の 29 と当てているもの', () => {
    expect(chipsOf(list(33), 32)).toEqual({ shown: [...list(29), saved(32)], more: true })
  })
})
