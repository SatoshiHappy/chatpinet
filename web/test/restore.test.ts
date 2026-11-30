// テーブル RS(レコードを戻す。データモデル §2.5)。線 1C が todo をテストに替える
import { describe, it } from 'vitest'

describe('テーブル RS', () => {
  it.todo('RS0 パスの id が正の整数でない → 404')
  it.todo('RS1 ボディが契約に合わない → 400 invalid_body')
  it.todo('RS2 レコードが無い → 404(消したレコードは戻せる)')
  it.todo('RS3 戻す先の履歴が無い → 404')
  it.todo('RS4 版が違う → 409')
  it.todo('RS5 戻す → 200・その履歴の内容・deleted_at を外す・version + 1・履歴 restore(廃止・削除したものもそのまま戻す)')
})
