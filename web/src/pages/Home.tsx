import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import type { Res } from '../../shared/contracts'
import { Loading, Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { api } from '../lib/api'
import { homeWidgets } from '../lib/home'
import { useMe, useModules, useUsers } from '../lib/queries'

type SavedSearch = Res<'GET /api/saved-searches'>['savedSearches'][number]

/** ホーム(v1 の画面仕様の「ホーム」): 全体の検索・保存条件のウィジェット・書き出しが止まった知らせ。モジュールはメニュー(ハンバーガー)から開く */
export function Home() {
  const me = useMe()
  return (
    <Screen title="ChatPinet">
      {me.data?.backupStale && (
        <p className="notice" role="alert">
          バックアップが 2 日以上取れていません。
        </p>
      )}
      <SearchBox />
      <Widgets />
    </Screen>
  )
}

function Widgets() {
  const me = useMe()
  const users = useUsers()
  const modules = useModules()
  const saved = useQuery({ queryKey: ['GET /api/saved-searches'], queryFn: () => api('GET /api/saved-searches') })
  if (me.isPending || users.isPending || modules.isPending || saved.isPending) return <Loading />
  if (me.isError || users.isError || modules.isError || saved.isError) return <p className="error">ウィジェットを読み込めませんでした。</p>
  const hidden = users.data.users.find((u) => u.id === me.data.id)?.hiddenModuleIds ?? []
  const widgets = homeWidgets(saved.data.savedSearches, modules.data.modules, hidden)
  if (widgets.length === 0) return <p className="empty">ホームに出す保存条件はまだありません(一覧の絞り込みで「ホームに表示」を選んで保存すると出ます)。</p>
  return (
    <div className="widgets">
      {widgets.map((w) => (
        <Widget key={w.id} saved={w} moduleLabel={w.moduleLabel} />
      ))}
    </div>
  )
}

/** 1 つのウィジェット: 名前・対象のモジュール・当たるレコードを homeCount 件・「すべて見る」(保存条件を有効にした一覧) */
function Widget({ saved, moduleLabel }: { saved: SavedSearch; moduleLabel: string | null }) {
  const body = {
    ...(saved.moduleId === null ? {} : { moduleId: saved.moduleId }),
    condition: saved.condition,
    ...(saved.sortField === null ? {} : { sortField: saved.sortField }),
    sortDirection: saved.sortDirection,
    limit: saved.homeCount,
  }
  // 鍵の頭は条件で探すの鍵(書いた後の読み直し = refreshAfterWrite がまとめて無効にする)
  const result = useQuery({ queryKey: ['POST /api/records/query', body], queryFn: () => api('POST /api/records/query', { body }) })
  const all = `${saved.moduleId === null ? '/all' : `/m/${saved.moduleId}`}?ss=${saved.id}`
  return (
    <section className="block widget" aria-label={saved.name}>
      <h2>{saved.name}</h2>
      <p className="hint">{moduleLabel ?? 'すべてのモジュール'}</p>
      {result.isPending ? (
        <Loading />
      ) : result.isError ? (
        <p className="error">読み込めませんでした。</p>
      ) : result.data.records.length === 0 ? (
        <p className="empty">当たるレコードはありません。</p>
      ) : (
        <ul className="list">
          {result.data.records.map((r) => (
            <li key={r.id}>
              <Link to={`/r/${r.id}`}>{r.title}</Link>
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link to={all}>すべて見る{result.data ? `(${result.data.total} 件)` : ''}</Link>
      </p>
    </section>
  )
}
