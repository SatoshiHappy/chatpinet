// メニューに出すモジュール(テーブル VS の VS1・VS2・VS9): 廃止していない・そのユーザーが非表示にしていないモジュールを、カテゴリごとにまとめる
// (v1 のハンバーガーのドロワーと同じ。カテゴリの並びは、各カテゴリの最初のモジュールの並び = sortOrder の順)
type MenuModule = { id: number; label: string; category: string; sortOrder: number; archived: boolean }

/** 廃止していない・そのユーザーが非表示にしていないモジュール(テーブル VS の VS2・VS9。メニュー・画面下部のメニュー・ホームのウィジェット) */
export const isShownModule = (m: { id: number; archived: boolean }, hidden: ReadonlySet<number>) => !m.archived && !hidden.has(m.id)

export type MenuGroup<M> = { category: string; modules: M[] }

export function menuGroups<M extends MenuModule>(modules: readonly M[], hiddenIds: readonly number[]): MenuGroup<M>[] {
  const hidden = new Set(hiddenIds)
  const groups = new Map<string, M[]>()
  for (const m of [...modules].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)) {
    if (!isShownModule(m, hidden)) continue
    const list = groups.get(m.category) ?? []
    list.push(m)
    groups.set(m.category, list)
  }
  return [...groups].map(([category, ms]) => ({ category, modules: ms }))
}

/** モジュールの id から表示名(横断の一覧の行に添える) */
export const labelsById = (modules: readonly { id: number; label: string }[]): ReadonlyMap<number, string> => new Map(modules.map((m) => [m.id, m.label]))
