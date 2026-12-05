// ホームに出すウィジェット(見た目.md のホーム・テーブル VS のホームの列): ホームに出す保存条件のうち、
// モジュールを指すものは、そのモジュールが有効(VS2)で、そのユーザーが非表示にしていない(VS9)ものだけ。横断(moduleId = null)は出す
// (横断のウィジェットのレコードから廃止・非表示のモジュールを除くのは条件で探すの API = テーブル QS の QS5)。並びは保存条件の並び(API の順)
type Saved = { id: number; moduleId: number | null; showOnHome: boolean; sortOrder: number }
type Module = { id: number; archived: boolean }

export type HomeWidget<S, M> = { saved: S; module: M | null }

export function homeWidgets<S extends Saved, M extends Module>(saved: readonly S[], modules: readonly M[], hiddenIds: readonly number[]): HomeWidget<S, M>[] {
  const hidden = new Set(hiddenIds)
  const byId = new Map(modules.map((m) => [m.id, m]))
  return saved.flatMap((s): HomeWidget<S, M>[] => {
    if (!s.showOnHome) return []
    if (s.moduleId === null) return [{ saved: s, module: null }]
    const m = byId.get(s.moduleId)
    return m && !m.archived && !hidden.has(m.id) ? [{ saved: s, module: m }] : []
  })
}

/** 並べ替えで 1 つを動かす(範囲の外へは動かさない) */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  const target = Math.max(0, Math.min(list.length - 1, to))
  if (from === target || from < 0 || from >= list.length) return [...list]
  const out = [...list]
  const [item] = out.splice(from, 1) as [T]
  out.splice(target, 0, item)
  return out
}

/**
 * 並べ替えの保存: ホームに出ているものが今持つ並びの番号(席)を、新しい順に配り直し、番号が変わるものだけを直す
 * (ホームに出ていない保存条件と、動かさなかったものは直さない)。席の番号が重なっていれば(並びが決まらない)、全部を 0 からの番号に直す
 */
export function sortOrderPatches(all: readonly Pick<Saved, 'id' | 'sortOrder'>[], shownInNewOrder: readonly number[]): { id: number; sortOrder: number }[] {
  const current = new Map(all.map((s) => [s.id, s.sortOrder]))
  const shown = new Set(shownInNewOrder)
  const seats = all.filter((s) => shown.has(s.id)).map((s) => s.sortOrder)
  const distinct = new Set(all.map((s) => s.sortOrder)).size === all.length
  if (distinct) return shownInNewOrder.flatMap((id, i) => (current.get(id) === seats[i] ? [] : [{ id, sortOrder: seats[i] as number }]))
  const next = [...shownInNewOrder]
  const ordered = all.map((s) => (shown.has(s.id) ? (next.shift() ?? s.id) : s.id))
  return ordered.flatMap((id, i) => (current.get(id) === i ? [] : [{ id, sortOrder: i }]))
}
