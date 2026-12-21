// レコードの画面の戻る(‹)の行き先(見た目.md の「画面: 一覧とレコード」)。
// レコードを開いた画面(一覧・絞り込み・保存条件・検索・ホーム・ビュー・のぞき見の元のレコード)の URL を、履歴の state に載せて渡す。
// 編集・複製・追加の画面はそれを受け継ぎ、保存して移ったレコードの画面でも同じ所へ戻る。URL を直に開いた・読めないときは呼び手の既定(モジュールの一覧)
import { useLocation } from 'react-router'

export type BackState = { back: string }

/** 履歴の state から戻る先を読む。アプリの中のパス(/ で始まり // で始まらない)だけを受ける */
export function backOf(state: unknown): BackState | undefined {
  if (typeof state !== 'object' || state === null || !('back' in state)) return undefined
  const back = (state as { back: unknown }).back
  return typeof back === 'string' && back.startsWith('/') && !back.startsWith('//') ? { back } : undefined
}

/** 今の画面へ戻らせる state(この画面からレコードを開くリンクに渡す) */
export function useBackHere(): BackState {
  const { pathname, search } = useLocation()
  return { back: pathname + search }
}

/** この画面が受け取った戻る先(レコード・編集・複製・追加の画面。次の画面へ受け継ぐ) */
export function useBackCarried(): BackState | undefined {
  return backOf(useLocation().state)
}
