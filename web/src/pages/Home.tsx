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
      ) : modules.data.modules.length === 0 ? (
        <p className="empty">モジュールがまだありません(AI から作れます)。</p>
      ) : (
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
    </Screen>
  )
}
