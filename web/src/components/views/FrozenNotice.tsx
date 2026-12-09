import { useState } from 'react'
import { Button } from '../ui/button'
import { frozenNote, takeOpenMark, type OpenViewMark } from '../../lib/views'

// アプリを読み込んだときに 1 回だけ読む印(表 VF の VF3・VF4)。最初の画面を描くとき = 枠が印を付け直す前に読む
let atStart: OpenViewMark | null | undefined

/** 前に開いたビューで固まったようなら、画面の頭に知らせる(閉じるまで、どの画面でも出す) */
export function FrozenNotice() {
  const [mark, setMark] = useState(() => {
    atStart ??= takeOpenMark(localStorage)
    return atStart
  })
  if (mark === null) return null
  return (
    <div role="status" className="frozen-notice">
      <p>{frozenNote(mark)}</p>
      <Button
        variant="text"
        onClick={() => {
          atStart = null
          setMark(null)
        }}
      >
        閉じる
      </Button>
    </div>
  )
}
