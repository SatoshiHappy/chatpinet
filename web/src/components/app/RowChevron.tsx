// 行の右端の ›(見た目.md の「テーマ: Soft Cute」のアイコンのボタン: さらに薄い緑の丸 28 に緑の線)。押す所は行の全体なので、飾りとして読み上げない
import { ChevronRight } from 'lucide-react'

export function RowChevron() {
  return <ChevronRight aria-hidden="true" className="size-7 shrink-0 rounded-full bg-chip p-1 text-primary" />
}
