import { useState } from 'react'
import { Button } from '../ui/button'
import { frozenNote, type OpenViewFlag } from '../../lib/views'

/** 前に開いたビューで固まったようなら、画面の上に知らせる(表 VF の VF3。閉じるまで、どの画面でも出す)。flag = アプリを読み込んだときに 1 回だけ読んだフラグ(main.tsx) */
export function FrozenNotice({ flag }: { flag: OpenViewFlag | null }) {
  const [shown, setShown] = useState(flag)
  if (shown === null) return null
  return (
    <div role="status" className="frozen-notice">
      <p>{frozenNote(shown)}</p>
      <Button variant="text" onClick={() => setShown(null)}>
        閉じる
      </Button>
    </div>
  )
}
