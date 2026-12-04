import { Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useMe } from '../lib/queries'

/** ホーム(v1 の画面仕様の「ホーム」): 全体の検索・保存条件のウィジェット・書き出しが止まった知らせ。モジュールはメニュー(ハンバーガー)から開く */
export function Home() {
  const me = useMe()
  return (
    <Screen title="ChatPinet" tabs={null}>
      {me.data?.backupStale && (
        <p className="notice" role="alert">
          バックアップが 2 日以上取れていません。
        </p>
      )}
      <SearchBox />
    </Screen>
  )
}
