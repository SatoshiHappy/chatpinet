// レコードの画面の戻る(‹)の行き先(見た目.md の「画面: 一覧とレコード」)。
// レコードを開いた画面(一覧・絞り込み・保存条件・検索・ホーム・ビュー・のぞき見の元のレコード)の URL を、履歴の state に載せて渡す。
// 開いた画面が自分の戻る先を受け取っていれば、それも中に持つ(のぞき見で開いたレコード → ‹ → 元のレコード → ‹ → 元の一覧)。
// 編集・複製・追加の画面はそれを受け継ぎ、保存して移ったレコードの画面でも同じ所へ戻る。URL を直に開いた・読めないときは呼び手の既定(モジュールの一覧)
import { useMemo } from 'react'
import { useLocation } from 'react-router'

/** 戻る(‹)のリンク: back へ移り、移った画面へ state を渡す(その画面の戻る先) */
export type BackState = { back: string; state?: BackState }

/** 中に持つ戻る先の深さの上限(のぞき見を重ねても履歴の state を膨らませない。超えた古い分は捨てる) */
const MAX_DEPTH = 20

/** アプリの中のパス(/ で始まり、ブラウザの URL の読み方で同じサイトに留まる。//host・/\\host・間に改行やタブを挟んだものは別のサイトと読む) */
const BASE = 'https://app.invalid'
function inApp(path: string): boolean {
  if (!path.startsWith('/')) return false
  // URL.canParse は iOS 17 から。古い WebKit でも描画を落とさないよう、読めないものは try で受ける
  try {
    return new URL(path, BASE).origin === BASE
  } catch {
    return false
  }
}

/** 履歴の state から戻る先を読む。アプリの中のパスだけを受ける */
export function backOf(state: unknown, depth = 0): BackState | undefined {
  if (depth >= MAX_DEPTH || typeof state !== 'object' || state === null || !('back' in state)) return undefined
  const { back, state: inner } = state as { back: unknown; state?: unknown }
  if (typeof back !== 'string' || !inApp(back)) return undefined
  return { back, state: backOf(inner, depth + 1) }
}

/** 今の画面へ戻らせる state(この画面からレコードを開くリンクに渡す)。今の画面が受け取った戻る先も中に持つ */
export function useBackHere(): BackState {
  const { pathname, search } = useLocation()
  const carried = useBackCarried()
  return useMemo(() => ({ back: pathname + search, state: carried }), [pathname, search, carried])
}

/** この画面が受け取った戻る先(レコード・編集・複製・追加の画面。次の画面へ受け継ぐ) */
export function useBackCarried(): BackState | undefined {
  const { state } = useLocation()
  // state は移るまで同じものなので、読むのは移った時の 1 回
  return useMemo(() => backOf(state), [state])
}
