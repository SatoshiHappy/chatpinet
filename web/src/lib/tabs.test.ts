// フッター(データモデル §2 の 17)
import { describe, expect, it } from 'vitest'
import { tabModules } from './tabs'

const mod = (id: number, o: { category?: string; sortOrder?: number; archived?: boolean } = {}) => ({ id, label: `m${id}`, category: '', sortOrder: id, archived: false, ...o })

describe('tabModules', () => {
  it('選んでいなければメニューの順(カテゴリのまとめ)の先頭 5 つ。廃止と非表示を除く', () => {
    const modules = [mod(1, { category: 'b' }), mod(2, { category: 'a' }), mod(3, { category: 'b' }), mod(4, { archived: true }), mod(5), mod(6), mod(7), mod(8)]
    // メニュー: カテゴリ b(1・3)→ a(2)→ 空(5・6・7・8)。4 は廃止・6 は非表示
    expect(tabModules(modules, [6], []).map((m) => m.id)).toEqual([1, 3, 2, 5, 7])
  })
  it('選んであればその順。廃止・非表示・無いものは除き、埋めない', () => {
    const modules = [mod(1), mod(2), mod(3, { archived: true }), mod(4), mod(5)]
    expect(tabModules(modules, [4], [5, 3, 4, 99, 1]).map((m) => m.id)).toEqual([5, 1])
  })
  it('モジュールが 5 つより少なければ全部', () => {
    expect(tabModules([mod(1), mod(2)], [], []).map((m) => m.id)).toEqual([1, 2])
  })
})
