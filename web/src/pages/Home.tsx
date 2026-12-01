import { Link } from 'react-router'
import { Loading, Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useMe, useModules } from '../lib/queries'

export function Home() {
  const me = useMe()
  const modules = useModules()
  return (
    <Screen title="ChatPinet">
      {me.data?.backupStale && (
        <p className="notice" role="alert">
          バックアップが 2 日以上取れていません。
        </p>
      )}
      <SearchBox />
      {modules.isPending ? (
        <Loading />
      ) : modules.isError ? (
        <p className="error">読み込めませんでした。</p>
      ) : modules.data.modules.every((m) => m.archived) ? (
        <p className="empty">モジュールがまだありません(管理の画面か AI から作れます)。</p>
      ) : (
        // 廃止したモジュールはメニューに出さない(テーブル VS の VS2。管理の画面には出す)
        <ul className="list" aria-label="モジュール">
          {modules.data.modules
            .filter((m) => !m.archived)
            .map((m) => (
              <li key={m.id}>
                <Link to={`/m/${m.id}`}>{m.label}</Link>
              </li>
            ))}
        </ul>
      )}
      <p>
        <Link to="/admin">モジュールとフィールドの管理</Link>
      </p>
    </Screen>
  )
}
