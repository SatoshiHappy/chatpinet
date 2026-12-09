// 画面下部のメニューの上の端までの空きに合わせる(一覧の行の高さ = 見た目.md の表 LH・ビューの枠の高さ = 「画面: ビュー」)
import { useLayoutEffect, type RefObject } from 'react'

/** 合わせる要素と画面下部のメニューの間のすき間(px) */
export const TABS_GAP = 8

/**
 * 要素の頭(top が決める)から画面下部のメニューの上の端(メニューが無ければ画面の下の端)までの空き − すき間を apply に渡す。
 * 画面の大きさ・メニューの出入り(メニューは自分の行を読み終えてから main の隣に足される)・main の大きさ(上に知らせが出入りする)が変わると、
 * 次の描画で測り直す(測り直すと main の大きさがまた変わるので、同じ描画の中で直さない = ResizeObserver の繰り返しの警告を出さない)。
 * top と apply はモジュールの関数を渡す(最初の描画のものを使い続ける)
 */
export function useFitAboveTabs<E extends HTMLElement>(ref: RefObject<E | null>, top: (el: E) => number, apply: (el: E, avail: number) => void) {
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    const fit = () => apply(el, (document.querySelector('.bottom-tabs')?.getBoundingClientRect().top ?? innerHeight) - top(el) - TABS_GAP)
    let raf = 0
    const later = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(fit)
    }
    fit()
    addEventListener('resize', later)
    const main = el.closest('main')
    const tabs = new MutationObserver(later)
    if (main?.parentElement) tabs.observe(main.parentElement, { childList: true })
    const resize = new ResizeObserver(later)
    if (main) resize.observe(main)
    return () => {
      removeEventListener('resize', later)
      tabs.disconnect()
      resize.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [ref, top, apply])
}
