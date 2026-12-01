// テーブル MN(MCP の名前を id に直す。データモデル §2.14・§2.15)。線 3A が todo をテストに替える
import { describe, it } from 'vitest'

describe('テーブル MN', () => {
  it.todo('MN1 無い・廃止のモジュール → unknown_module')
  it.todo('MN2 定義を直すツールは廃止のモジュールを受ける')
  it.todo('MN3 無い・廃止のフィールド → unknown_field(有効なフィールドの一覧)')
  it.todo('MN4 定義を直すツールは廃止のフィールドを受ける')
  it.todo('MN5 無い・廃止の選択肢 → invalid_value(有効なラベルの一覧)')
  it.todo('MN6 update_option の無い選択肢 → unknown_option')
  it.todo('MN7 無いブロック → 末尾に作る')
  it.todo('MN8 レコードを書くツールの無いタグ → 作る')
  it.todo('MN9 条件木の無いタグ → unknown_tag')
  it.todo('MN10 無い保存条件 → unknown_saved_search')
  it.todo('MN11 全部ある → API を呼び、断りは名前に直す')
})
