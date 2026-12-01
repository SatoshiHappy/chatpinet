// テーブル SS(保存条件を書く。データモデル §2.12)。線 2A が todo をテストに替える
import { describe, it } from 'vitest'

describe('テーブル SS', () => {
  it.todo('SS0 パスの id が正の整数でない → 404')
  it.todo('SS1 体が契約に合わない → 400 invalid_body')
  it.todo('SS2 無い・ほかのユーザーのもの → 404')
  it.todo('SS3 名前が自分の保存条件と重なる → 409 duplicate_name')
  it.todo('SS4 無いモジュール → 400 invalid_value')
  it.todo('SS5 条件と並びが CD で断る → 400 invalid_condition')
  it.todo('SS6 作る 201・直す 200')
  it.todo('SS7 消す → 200・行を消す')
})
