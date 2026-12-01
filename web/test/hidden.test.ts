// テーブル HD・VS9(非表示。データモデル §2.13・§2.7)。線 2B が todo をテストに替える
import { describe, it } from 'vitest'

describe('テーブル HD', () => {
  it.todo('HD0 パスの id が正の整数でない → 404')
  it.todo('HD1 体が契約に合わない → 400 invalid_body')
  it.todo('HD2 無いユーザー → 404')
  it.todo('HD3 無いモジュールの id → 400 invalid_value')
  it.todo('HD4 全部ある → 200・一覧で置き換える')
})

describe('テーブル VS', () => {
  it.todo('VS9 非表示のモジュールは画面の横断の検索とホームに出さない・MCP は変わらない')
})
