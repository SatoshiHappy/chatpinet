// 横に 1 枚ずつ止まる帯(一覧のページ・レコードの板)の今の位置と、スクロールが止まった時の知らせ

/** 帯の位置から今の 1 枚(横の幅で割った位置) */
export const pageIndex = (el: HTMLElement) => Math.round(el.scrollLeft / Math.max(1, el.clientWidth))

/** スクロールが止まったら fn を呼ぶ(scrollend の無いブラウザは、止まって 150ms 後)。返す関数で外す */
export function onScrollSettle(el: HTMLElement, fn: () => void): () => void {
  if ('onscrollend' in window) {
    el.addEventListener('scrollend', fn, { passive: true })
    return () => el.removeEventListener('scrollend', fn)
  }
  let idle: ReturnType<typeof setTimeout> | undefined
  const onScroll = () => {
    clearTimeout(idle)
    idle = setTimeout(fn, 150)
  }
  el.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    clearTimeout(idle)
    el.removeEventListener('scroll', onScroll)
  }
}

/**
 * いま見えている板の番号(止まっていれば 1 枚、送っている途中なら隣り合う 2 枚)。
 * 板の左右の端は帯の見える範囲の左端からの位置(px)。見える幅が 1px 未満の板(小数の画素のずれ)は数えない
 */
export function pagesInView(panes: readonly { left: number; right: number }[], width: number): number[] {
  return panes.flatMap((p, i) => (Math.min(p.right, width) - Math.max(p.left, 0) >= 1 ? [i] : []))
}
