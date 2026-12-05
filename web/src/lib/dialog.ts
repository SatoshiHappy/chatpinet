// モーダルの dialog を外(::backdrop)を押して閉じる(modern-web-guidance の light-dismiss-a-dialog。closedby="any" の無いブラウザも同じに動く)
import type { MouseEvent } from 'react'

/** dialog の onClick に渡す。外を押すと要素そのものが押されたことになる。links = 中のリンクを押しても閉じる(移った先の画面に dialog を残さない) */
export const lightDismiss =
  ({ links = false } = {}) =>
  (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget || (links && (e.target as Element).closest('a'))) e.currentTarget.close()
  }
