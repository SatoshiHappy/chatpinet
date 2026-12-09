// 画面下部のメニューに出すモジュール(データモデル §2 の 17・テーブル TB): 選んであればその順で、廃止と非表示を除く(上限の数に足りなくても埋めない。前の上限で多く選んでいれば先頭から上限まで)。
// 選んでいなければ、メニューの順(カテゴリごとのまとめ = lib/menu.ts)の先頭から上限の数
import { TAB_MODULES_MAX } from '../../shared/module-looks'
import { menuGroups } from './menu'

type TabModule = { id: number; label: string; category: string; sortOrder: number; archived: boolean }

export function tabModules<M extends TabModule>(modules: readonly M[], hiddenIds: readonly number[], tabIds: readonly number[]): M[] {
  return chosenOf(menuOrder(modules, hiddenIds), tabIds)
}

/** メニューに出るモジュール(廃止・非表示を除く)をメニューの順で */
function menuOrder<M extends TabModule>(modules: readonly M[], hiddenIds: readonly number[]): M[] {
  return menuGroups(modules, hiddenIds).flatMap((g) => g.modules)
}

function chosenOf<M extends TabModule>(visible: readonly M[], tabIds: readonly number[]): M[] {
  if (tabIds.length === 0) return visible.slice(0, TAB_MODULES_MAX)
  const byId = new Map(visible.map((m) => [m.id, m]))
  return tabIds.flatMap((id) => byId.get(id) ?? []).slice(0, TAB_MODULES_MAX)
}

/** 設定の「画面下部のメニュー」: 出ている並び(chosen)と、足せるモジュール(メニューの順。廃止・非表示・出ているものを除く) */
export function tabChoices<M extends TabModule>(modules: readonly M[], hiddenIds: readonly number[], tabIds: readonly number[]): { chosen: M[]; rest: M[] } {
  const visible = menuOrder(modules, hiddenIds)
  const chosen = chosenOf(visible, tabIds)
  const inTabs = new Set(chosen.map((m) => m.id))
  return { chosen, rest: visible.filter((m) => !inTabs.has(m.id)) }
}

/** 画面下部のメニューを出す画面(ホーム・モジュールの一覧・レコード・ビューの画面だけ。ほかの画面はメニューを出さない = 型で止める) */
export type TabScreen = { kind: 'home' } | { kind: 'list'; module: number } | { kind: 'record'; module: number } | { kind: 'view'; module: number }

/** メニューの項目の aria-current(見た目.md の表 BT)。item = 項目のモジュールの id(ホームは null)。その画面なら page、そのモジュールのレコードとビューなら true */
export function tabCurrent(item: number | null, screen: TabScreen): 'page' | 'true' | undefined {
  if (screen.kind === 'home') return item === null ? 'page' : undefined
  if (item !== screen.module) return undefined
  return screen.kind === 'list' ? 'page' : 'true'
}
