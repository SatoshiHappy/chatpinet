import { Link } from 'react-router'
import { useViews } from '../../lib/queries'
import { listPath } from '../../lib/saved-search'
import { viewPath, viewTabs } from '../../lib/views'

/**
 * 切り替えのピル(見た目.md の「画面: ビュー」・表 VT): 「一覧」と、そのモジュールの廃止していないビュー。ページを替えるリンク(選んだものは aria-current)。
 * open = 開いているビューの id(一覧の画面は null)。ビューを読めない間・読めないときは、一覧の画面では出さない
 */
export function ViewTabs({ moduleId, open }: { moduleId: number; open: number | null }) {
  const views = useViews()
  const tabs = viewTabs(views.data?.views ?? [], moduleId, open)
  if (tabs.length === 0) return null
  return (
    <nav aria-label="見方" className="rtabs view-tabs">
      {tabs.map((t) => (
        <Link
          key={t.viewId ?? 'list'}
          to={t.viewId === null ? listPath(moduleId) : viewPath(moduleId, t.viewId)}
          // 戻るでビューの間を行き来しない(ピルは見方の切り替え。戻るは前の画面へ)
          replace
          className="button"
          aria-current={t.selected ? 'page' : undefined}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
