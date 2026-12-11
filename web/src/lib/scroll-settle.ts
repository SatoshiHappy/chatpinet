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
 * 帯の位置から、いま見えている板の番号(止まっていれば 1 枚、送っている途中なら隣り合う 2 枚)。
 * 止まった位置のわずかなずれ(小数の画素)は 1 枚に数える
 */
export function pagesInView(scrollLeft: number, width: number, count: number): number[] {
  if (count <= 0) return []
  const pos = Math.min(Math.max(scrollLeft / Math.max(1, width), 0), count - 1)
  const near = Math.round(pos)
  if (Math.abs(pos - near) < 0.01) return [near]
  return [Math.floor(pos), Math.ceil(pos)]
}
