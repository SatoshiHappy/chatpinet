// 画面下部のメニュー(データモデル §2 の 17)
import { describe, expect, it } from 'vitest'
import { tabChoices, tabCurrent, tabModules } from './tabs'

const mod = (id: number, o: { category?: string; sortOrder?: number; archived?: boolean } = {}) => ({ id, label: `m${id}`, category: '', sortOrder: id, archived: false, ...o })

describe('tabModules', () => {
  it('選んでいなければメニューの順(カテゴリのまとめ)の先頭 4 つ。廃止と非表示を除く', () => {
    const modules = [mod(1, { category: 'b' }), mod(2, { category: 'a' }), mod(3, { category: 'b' }), mod(4, { archived: true }), mod(5), mod(6), mod(7), mod(8)]
    // メニュー: カテゴリ b(1・3)→ a(2)→ 空(5・6・7・8)。4 は廃止・6 は非表示
    expect(tabModules(modules, [6], []).map((m) => m.id)).toEqual([1, 3, 2, 5])
  })
  it('前に上限より多く選んでいたら、先頭から上限の数まで', () => {
    const modules = [mod(1), mod(2), mod(3), mod(4), mod(5)]
    expect(tabModules(modules, [], [5, 4, 3, 2, 1]).map((m) => m.id)).toEqual([5, 4, 3, 2])
  })
  it('選んであればその順。廃止・非表示・無いものは除き、埋めない', () => {
    const modules = [mod(1), mod(2), mod(3, { archived: true }), mod(4), mod(5)]
    expect(tabModules(modules, [4], [5, 3, 4, 99, 1]).map((m) => m.id)).toEqual([5, 1])
  })
  it('モジュールが 4 つより少なければ全部', () => {
    expect(tabModules([mod(1), mod(2)], [], []).map((m) => m.id)).toEqual([1, 2])
  })
})

describe('tabChoices', () => {
  it('出ている並びと、足せるモジュール(メニューの順・廃止・非表示・出ているものを除く)', () => {
    const modules = [mod(1), mod(2), mod(3, { archived: true }), mod(4), mod(5), mod(6)]
    const { chosen, rest } = tabChoices(modules, [4], [5, 1])
    expect(chosen.map((m) => m.id)).toEqual([5, 1])
    expect(rest.map((m) => m.id)).toEqual([2, 6])
  })
  it('選んでいなければ既定の 4 つが並びで、残りが足せる', () => {
    const modules = [mod(1), mod(2), mod(3), mod(4), mod(5), mod(6)]
    const { chosen, rest } = tabChoices(modules, [], [])
    expect(chosen.map((m) => m.id)).toEqual([1, 2, 3, 4])
    expect(rest.map((m) => m.id)).toEqual([5, 6])
  })
})

describe('表 BT tabCurrent', () => {
  const home = { kind: 'home' } as const
  const list = (module: number) => ({ kind: 'list', module }) as const
  const record = (module: number) => ({ kind: 'record', module }) as const
  const view = (module: number) => ({ kind: 'view', module }) as const
  it('BT1 BT2 ホームの項目は、ホームを開いているときだけ page', () => {
    expect(tabCurrent(null, home)).toBe('page')
    expect(tabCurrent(null, list(3))).toBeUndefined()
    expect(tabCurrent(null, record(3))).toBeUndefined()
  })
  it('BT3 そのモジュールの一覧は page', () => {
    expect(tabCurrent(3, list(3))).toBe('page')
  })
  it('BT4 そのモジュールのレコードは true', () => {
    expect(tabCurrent(3, record(3))).toBe('true')
  })
  it('BT5 ホーム・ほかのモジュールでは付けない', () => {
    expect(tabCurrent(3, home)).toBeUndefined()
    expect(tabCurrent(3, list(4))).toBeUndefined()
    expect(tabCurrent(3, record(4))).toBeUndefined()
    expect(tabCurrent(3, view(4))).toBeUndefined()
    expect(tabCurrent(null, view(3))).toBeUndefined()
  })
  it('BT6 そのモジュールのビューは true', () => {
    expect(tabCurrent(3, view(3))).toBe('true')
  })
})
