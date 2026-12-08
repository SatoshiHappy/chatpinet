// まとまりの見出しの頭のアイコンのタイル(見た目.md の「テーマ: Soft Cute」の原則 5・部品の「まとまりの見出し」):
// 30×30・角 10・モジュールの色の一式の地と字に線のアイコン 17。色を省くと薄い緑の地に緑(styles.css の .tile)。飾りなので読み上げない(見出しの字が名前を持つ)
import type { LucideIcon } from 'lucide-react'
import type { MODULE_COLORS } from '../../../shared/module-looks'

export function HeadingTile({ icon: Icon, color }: { icon: LucideIcon; color?: (typeof MODULE_COLORS)[number] }) {
  return (
    <span aria-hidden="true" className="tile" data-module-color={color}>
      <Icon className="size-4.25" strokeWidth={2.2} />
    </span>
  )
}
