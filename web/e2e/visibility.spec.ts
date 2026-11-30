// テーブル VS(見え方。データモデル §2.7)。VS1・VS2 の管理の画面とメニューは線 1A、VS3〜VS8 の詳細とフォームは線 1B が fixme をテストに替える
import { test } from '@playwright/test'

test.fixme('VS1 有効なモジュールはメニューと管理の画面に出る', async () => {})
test.fixme('VS2 廃止したモジュールはメニュー・一覧・検索に出ず、管理の画面に出て戻せる', async () => {})
test.fixme('VS3 有効なフィールドは詳細とフォームに出る', async () => {})
test.fixme('VS4 廃止したフィールドは詳細とフォームに出ず、保存しても値が残る', async () => {})
test.fixme('VS5 有効な選択肢はフォームの候補に出る', async () => {})
test.fixme('VS6 廃止した選択肢は、選んであるときだけ「廃止」と添えて出る', async () => {})
test.fixme('VS7 有効なレコードは関連の候補に出る', async () => {})
test.fixme('VS8 消したレコードは関連の候補に出ず、指してあれば「削除済み」と出る・指される側の一覧に出ない', async () => {})
