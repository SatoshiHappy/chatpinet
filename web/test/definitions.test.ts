// テーブル DF(定義を書く。データモデル §2.6)。線 1A が todo をテストに替える(フィールドを作るの一部は values.test.ts)
import { describe, it } from 'vitest'

describe('テーブル DF', () => {
  it.todo('DF0 パスの id が正の整数でない → 404(直す・ブロックと選択肢を足す)')
  it.todo('DF1 ボディが契約に合わない(型と config を直す要求を含む)→ 400 invalid_body')
  it.todo('DF2 対象が無い → 404')
  it.todo('DF3 名前・ラベルが同じ親の中で重なる(廃止したものを含む)→ 409 duplicate_name')
  it.todo('DF4 指す先が無い・ほかのモジュールのブロック・enum でないフィールドに選択肢 → 400 invalid_value')
  it.todo('DF5 作る → 201・直す → 200(名前の変更・廃止と戻す・並び)')
})
