// 実行時のビューの親の画面(基盤 §13・見た目.md の「画面: ビュー」): 切り替えのピル(表 VT)・ビューの画面の中身(表 VO)・枠の上の知らせ(表 VN)・
// 開いたまま固まったときのフラグ(表 VF)
import type { Res } from '../../shared/contracts'

export type ViewSummary = Res<'GET /api/views'>['views'][number]

/** ビューの画面の URL */
export const viewPath = (moduleId: number, viewId: number) => `/m/${moduleId}/v/${viewId}`

/** 切り替えのピル 1 つ。viewId = null は「一覧」 */
export type ViewTab = { viewId: number | null; label: string; selected: boolean }

/** そのモジュールの廃止していないビュー(API の並び = 名前の順) */
export const moduleViews = (views: readonly ViewSummary[], moduleId: number): ViewSummary[] => views.filter((v) => v.moduleId === moduleId && !v.archived)

/**
 * 切り替えのピル(表 VT)。open = 開いているビューの id(一覧の画面は null)。
 * 一覧の画面でビューが無ければ出さない(空の配列)。ビューの画面ではいつも「一覧」を出す(戻る先)
 */
export function viewTabs(views: readonly ViewSummary[], moduleId: number, open: number | null): ViewTab[] {
  const list = moduleViews(views, moduleId)
  if (open === null && list.length === 0) return []
  return [{ viewId: null, label: '一覧', selected: open === null }, ...list.map((v) => ({ viewId: v.id, label: v.name, selected: v.id === open }))]
}

/** ビューの画面の中身(表 VO) */
export type ViewScreen = { kind: 'loading' } | { kind: 'error' } | { kind: 'missing' } | { kind: 'outdated'; view: ViewSummary } | { kind: 'open'; view: ViewSummary }

export function viewScreen(views: readonly ViewSummary[] | undefined, failed: boolean, moduleId: number, viewId: number): ViewScreen {
  if (views === undefined) return failed ? { kind: 'error' } : { kind: 'loading' }
  const view = moduleViews(views, moduleId).find((v) => v.id === viewId)
  if (view === undefined) return { kind: 'missing' }
  return view.outdated ? { kind: 'outdated', view } : { kind: 'open', view }
}

/** 枠の上の知らせ(表 VN)。どちらも宣言から数える(ビューが実際に描いた項目ではない) */
export function viewNotes(view: Pick<ViewSummary, 'undeclaredFieldCount' | 'archivedAliases'>): string[] {
  const notes: string[] = []
  if (view.undeclaredFieldCount > 0) notes.push(`このビューに渡していない項目が ${view.undeclaredFieldCount} 個あります`)
  if (view.archivedAliases.length > 0) notes.push(`廃止した項目を ${view.archivedAliases.length} 個使っています(その項目は出ません)`)
  return notes
}

/** 開いたまま固まったときのフラグ(表 VF)。端末に残す(ビューが PWA ごと固めると、親は消せないまま閉じられる = 基盤 §13 の代償) */
export const OPEN_VIEW_KEY = 'chatpinet:open_view'

export type OpenViewFlag = { viewId: number; name: string }

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const setOpenFlag = (store: Store, flag: OpenViewFlag) => store.setItem(OPEN_VIEW_KEY, JSON.stringify(flag))
export const clearOpenFlag = (store: Store) => store.removeItem(OPEN_VIEW_KEY)

/** アプリを開いたときに 1 回読む: フラグがあれば消して返す(形の崩れたフラグは無いものとする) */
export function takeOpenFlag(store: Store): OpenViewFlag | null {
  const raw = store.getItem(OPEN_VIEW_KEY)
  if (raw === null) return null
  store.removeItem(OPEN_VIEW_KEY)
  try {
    const v: unknown = JSON.parse(raw)
    if (typeof v === 'object' && v !== null && 'viewId' in v && 'name' in v && typeof v.viewId === 'number' && typeof v.name === 'string') return { viewId: v.viewId, name: v.name }
  } catch {
    // 壊れたフラグは捨てる(知らせを出さない)
  }
  return null
}

/** 固まった知らせの文 */
export const frozenNote = (flag: OpenViewFlag) => `前に「${flag.name}」を開いている間に、アプリが止まったようです。ビューを直すときは Claude に頼んでください。`
