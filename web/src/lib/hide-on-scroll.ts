// 下へ読み進める間は上のバーと画面下部のメニューを隠し、上へ戻すとすぐ出す(見た目.md のホーム・modern-web-guidance の content-first-noise-reduction)。
// CSS の scroll-state の問い合わせは iPhone の Safari に無いので、小さなスクリプトで向きを見る。隠すのは transform だけ(中身を動かさない)
import { useEffect, useState } from 'react'

/** 隠すときは true。バーの高さ(px)より下へ進んでから隠す(いちばん上の近くでちらつかせない) */
export function useHideOnScroll(barHeight: number) {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    let lastY = scrollY
    const onScroll = () => {
      // 端のゴムの伸び(iOS の上下のはね)で向きを取り違えないよう、範囲に収める
      const y = Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight))
      if (y === lastY) return
      setHidden(y > lastY && y > barHeight)
      lastY = y
    }
    addEventListener('scroll', onScroll, { passive: true })
    return () => removeEventListener('scroll', onScroll)
  }, [barHeight])
  return hidden
}
