// モーダルの dialog を外(::backdrop)を押して閉じる(modern-web-guidance の light-dismiss-a-dialog。closedby="any" の無いブラウザも同じに動く)
import type { MouseEvent } from 'react'

/** dialog の onClick に渡す。外を押すと要素そのものが押されたことになる。中のリンクを押しても閉じる
 *  (移った先の画面に dialog を残さない。次の画面が描かれる前に戻っても開いたままにしない = 見た目.md の表 LM の LM4・LM5) */
export const lightDismiss = (e: MouseEvent<HTMLDialogElement>) => {
  if (e.target === e.currentTarget || (e.target as Element).closest('a')) e.currentTarget.close()
}

/** 中のボタン(「閉じる」)の onClick に渡す。そのボタンのある dialog を閉じる */
export const closeDialog = (e: MouseEvent<HTMLElement>) => e.currentTarget.closest('dialog')?.close()
