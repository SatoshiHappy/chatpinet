import { Brand } from '../components/app/Brand'
import { HomeHero } from '../components/app/HomeHero'
import { HomeWidgets } from '../components/app/HomeWidgets'
import { Loading, Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useMe, useModules, useMyUser, useSavedSearches } from '../lib/queries'

/** ホーム(見た目.md のホーム): 検索の面(波)・保存条件のウィジェット・書き出しが止まった知らせ。モジュールはメニュー(ハンバーガー)と画面下部のメニューから開く */
export function Home() {
  const me = useMe()
  return (
    <Screen title={<Brand title="ChatPinet" />} tabs={{ module: null, list: true }} tone="soft">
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
  const my = useMyUser()
  const modules = useModules()
  const saved = useSavedSearches()
  if (my.isPending || modules.isPending || saved.isPending) return <Loading />
  if (my.isError || modules.isError || saved.isError) return <p className="error">ウィジェットを読み込めませんでした。</p>
  return <HomeWidgets saved={saved.data.savedSearches} modules={modules.data.modules} hiddenIds={my.hiddenIds} />
}
