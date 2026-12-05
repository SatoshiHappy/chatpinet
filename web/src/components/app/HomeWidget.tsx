// ホームのウィジェット(見た目.md のホーム): リスト名(モジュールのマーク + モジュールの色の蛍光ペン)・当たるレコードを 3 件ずつ縦に束ねて横に流す棚・「すべて見る」。
// 追加と直すは AI からだけ(2026-12-05 利用者)。ごみ箱はホームから外す(保存条件は残す)。並べ替えの間は見出しだけ(つまみは呼び手が渡す)
import { ArrowRight, ChevronRight, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { Res } from '../../../shared/contracts'
import { queryOf, savedListPath, type SavedSearch } from '../../lib/saved-search'
import { useQueryRecords } from '../../lib/queries'
import { columnValues, widgetColumns } from '../../lib/vals'
import { Button } from '../ui/button'
import { ModuleMark } from './ModuleMark'

type Module = Res<'GET /api/modules'>['modules'][number]

/** 横断のウィジェットのマーク(灰色の丸に「全」) */
const ALL = { label: '全', icon: null, color: null }

export function HomeWidget({ saved, module, labels, grip, onRemove }: { saved: SavedSearch; module: Module | null; labels: ReadonlyMap<number, string>; grip?: ReactNode; onRemove: () => void }) {
  const look = module ?? ALL
  return (
    <section aria-label={saved.name} data-module-color={look.color ?? 'unset'} className="rounded-surface bg-background px-3.5 pt-2 pb-1 shadow-card">
      <div className="flex min-h-13 items-center gap-1">
        {grip}
        <div className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2">
          <span className="row-span-2 size-[calc(18px*1.25+11px*1.45)]">
            <ModuleMark module={look} size="head" />
          </span>
          <h2 className="highlight m-0 max-w-full justify-self-start truncate text-head leading-[1.25] font-bold">{saved.name}</h2>
          <span className="truncate text-note leading-[1.45] text-muted-foreground">{module?.label ?? 'すべてのモジュール'}</span>
        </div>
        {grip === undefined && (
          <Button variant="icon" aria-label={`${saved.name}をホームから外す`} onClick={onRemove}>
            <Trash2 className="size-5 text-destructive" />
          </Button>
        )}
      </div>
      {grip === undefined && (
        <>
          <Shelf saved={saved} module={module} labels={labels} />
          <div className="dotted-top">
            <Link to={savedListPath(saved)} className="inline-flex min-h-11 items-center no-underline">
              <span className="inline-flex h-8 items-center gap-1 rounded-full bg-secondary px-3.5 text-label font-bold text-secondary-foreground">
                すべて見る
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </span>
            </Link>
          </div>
        </>
      )}
    </section>
  )
}

/** 当たるレコードの棚(3 件ずつ縦に束ね、束を横にスライドする。1 束ずつ止まる) */
function Shelf({ saved, module, labels }: { saved: SavedSearch; module: Module | null; labels: ReadonlyMap<number, string> }) {
  // homeCount は API と取り込みの両方で 1〜50 に止めてある(データモデル §2.12・§4)
  const result = useQueryRecords(queryOf(saved, saved.homeCount))
  if (result.isPending) return <p className="hint m-0 py-3 text-label">読み込み中…</p>
  if (result.isError) return <p className="error m-0 py-3 text-label">読み込めませんでした。</p>
  if (result.data.records.length === 0) return <p className="empty m-0 py-3 text-label">当たるレコードはありません。</p>
  const columns = module === null ? [] : widgetColumns(module.fields)
  return (
    <ul aria-label="レコード" className="shelf m-0 list-none p-0">
      {result.data.records.map((r) => {
        // 2 行目 = モジュールのウィジェットは一覧の列の先頭 5 つの値、横断のウィジェットはモジュール名
        const second = module === null ? (labels.get(r.moduleId) ?? '') : columnValues(columns, r.vals).map((v) => v.text).join(' · ')
        return (
          <li key={r.id} className="min-w-0">
            <Link to={`/r/${r.id}`} className="flex min-h-15 items-center gap-2 py-2 text-foreground no-underline">
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate text-body font-bold">{r.title}</span>
                {second !== '' && <span className="line-clamp-2 text-label leading-[1.35] text-muted-foreground">{second}</span>}
              </span>
              <ChevronRight aria-hidden="true" className="size-5.5 shrink-0 rounded-full bg-chip p-0.5 text-primary" />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
