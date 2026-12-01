// テーブル BK(まとめて作る。データモデル §2.16)。線 3A が todo をテストに替える
import { describe, it } from 'vitest'

describe('テーブル BK', () => {
  it.todo('BK0 パスの id が正の整数でない → 404')
  it.todo('BK1 体が契約に合わない → 400 invalid_body')
  it.todo('BK2 同じリクエスト ID・同じ体 → 201・前の結果(書かない)')
  it.todo('BK3 同じリクエスト ID・違う体 → 409 duplicate_request')
  it.todo('BK4 無いモジュール → 404')
  it.todo('BK5 断る件がある → 400 invalid_records(全部の件)')
  it.todo('BK6 全部合う → 201・各件 version 1・履歴 create')
})
