// 下のタブに出すモジュール(データモデル §2 の 17・テーブル TB): 選んであればその順で、廃止と非表示を除く(5 つに足りなくても埋めない)。
// 選んでいなければ、メニューの順(カテゴリごとのまとめ = lib/menu.ts)の先頭から 5 つ
import { TAB_MODULES_MAX } from '../../shared/module-looks'
import { menuGroups } from './menu'

type TabModule = { id: number; label: string; category: string; sortOrder: number; archived: boolean }

export function tabModules<M extends TabModule>(modules: readonly M[], hiddenIds: readonly number[], tabIds: readonly number[]): M[] {
  const visible = menuGroups(modules, hiddenIds).flatMap((g) => g.modules)
  if (tabIds.length === 0) return visible.slice(0, TAB_MODULES_MAX)
  const byId = new Map(visible.map((m) => [m.id, m]))
  return tabIds.flatMap((id) => byId.get(id) ?? [])
}
