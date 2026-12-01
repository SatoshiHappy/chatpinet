// ホームに出すウィジェット(v1 の画面仕様の「ホーム」・テーブル VS のホームの列): ホームに出す保存条件のうち、
// モジュールを指すものは、そのモジュールが有効(VS2)で、そのユーザーが非表示にしていない(VS9)ものだけ。横断(moduleId = null)は出す
// (横断のウィジェットのレコードから廃止・非表示のモジュールを除くのは条件で探すの API = テーブル QS の QS5)。並びは保存条件の並び(API の順)
type Saved = { moduleId: number | null; showOnHome: boolean }
type Module = { id: number; label: string; archived: boolean }

export type HomeWidget<S> = S & { moduleLabel: string | null }

export function homeWidgets<S extends Saved>(saved: readonly S[], modules: readonly Module[], hiddenIds: readonly number[]): HomeWidget<S>[] {
  const hidden = new Set(hiddenIds)
  const byId = new Map(modules.map((m) => [m.id, m]))
  return saved.flatMap((s): HomeWidget<S>[] => {
    if (!s.showOnHome) return []
    if (s.moduleId === null) return [{ ...s, moduleLabel: null }]
    const m = byId.get(s.moduleId)
    return m && !m.archived && !hidden.has(m.id) ? [{ ...s, moduleLabel: m.label }] : []
  })
}
