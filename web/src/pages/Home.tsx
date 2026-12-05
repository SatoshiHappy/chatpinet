import { HomeHero } from '../components/app/HomeHero'
import { HomeWidgets } from '../components/app/HomeWidgets'
import { Loading, Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useMe, useModules, useSavedSearches, useUsers } from '../lib/queries'

/** ホーム(見た目.md のホーム): 検索の面(波)・保存条件のウィジェット・書き出しが止まった知らせ。モジュールはメニュー(ハンバーガー)と下のタブから開く */
export function Home() {
  const me = useMe()
  return (
    <Screen title="ChatPinet" tabs={null} brand>
      <HomeHero>
        <SearchBox />
      </HomeHero>
      {me.data?.backupStale && (
        <p className="notice" role="alert">
          バックアップが 2 日以上取れていません。
        </p>
      )}
      <Widgets />
    </Screen>
  )
}

function Widgets() {
  const me = useMe()
  const users = useUsers()
  const modules = useModules()
  const saved = useSavedSearches()
  if (me.isPending || users.isPending || modules.isPending || saved.isPending) return <Loading />
  if (me.isError || users.isError || modules.isError || saved.isError) return <p className="error">ウィジェットを読み込めませんでした。</p>
  const hidden = users.data.users.find((u) => u.id === me.data.id)?.hiddenModuleIds ?? []
  return <HomeWidgets saved={saved.data.savedSearches} modules={modules.data.modules} hiddenIds={hidden} />
}
