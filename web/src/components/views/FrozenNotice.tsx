import { useState } from 'react'
import { Button } from '../ui/button'
import { frozenNote, takeOpenFlag, type OpenViewFlag } from '../../lib/views'

// アプリを読み込んだときに 1 回だけ読むフラグ(表 VF の VF3・VF4)。最初の画面を描くとき = 枠がフラグを付け直す前に読む。
// 読んだかは別に持つ(読んだ結果の null を「まだ」と取り違えると、後の画面がビューの画面のフラグを読んで、止まっていないのに知らせる)
let read = false
let atStart: OpenViewFlag | null = null

/** 前に開いたビューで固まったようなら、画面の頭に知らせる(閉じるまで、どの画面でも出す) */
export function FrozenNotice() {
  const [flag, setFlag] = useState(() => {
    if (!read) {
      read = true
      atStart = takeOpenFlag(localStorage)
    }
    return atStart
  })
  if (flag === null) return null
  return (
    <div role="status" className="frozen-notice">
      <p>{frozenNote(flag)}</p>
      <Button
        variant="text"
        onClick={() => {
          atStart = null
          setFlag(null)
        }}
      >
        閉じる
      </Button>
    </div>
  )
}
