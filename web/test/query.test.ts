// テーブル OT・CD・QS(条件木と条件で探す。データモデル §2.8〜§2.11)。線 2A が todo をテストに替える
import { describe, it } from 'vitest'

describe('テーブル OT', () => {
  it.todo('OT1 title は eq・ne・contains・not_contains だけ')
  it.todo('OT2 body は contains・not_contains だけ')
  it.todo('OT3 created_at・updated_at は gt・lt・gte・lte だけ(日本時間の日)')
  it.todo('OT4 text のフィールドは eq・ne・contains・not_contains だけ')
  it.todo('OT5 integer・rating のフィールドは eq・ne・gt・lt・gte・lte だけ')
  it.todo('OT6 tristate のフィールドは state だけ')
  it.todo('OT7 enum のフィールドは eq・ne だけ(multiple は選んだ中にある)')
  it.todo('OT8 relation のフィールドはどの演算子も断る')
})

describe('テーブル CD', () => {
  it.todo('CD1 形が合わない → 400 invalid_body')
  it.todo('CD2 無いフィールド・無いタグ → 400 invalid_condition')
  it.todo('CD3 演算子と型が合わない(並べられない対象を含む) → 400 invalid_condition')
  it.todo('CD4 値が合わない → 400 invalid_condition')
  it.todo('CD5 合う → 通す')
})

describe('テーブル QS', () => {
  it.todo('QS1 体が契約に合わない → 400 invalid_body')
  it.todo('QS2 無いモジュール → 404')
  it.todo('QS3 条件と並びが CD で断る → 400 invalid_condition')
  it.todo('QS4 モジュールを指定 → 200・そのモジュールの消していないレコード')
  it.todo('QS5 横断 → 200・廃止していないモジュール・画面は非表示を除く')
})
