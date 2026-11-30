// テーブル DL(レコードを消す。データモデル §2.4)。線 1B が todo をテストに替える
import { describe, it } from 'vitest'

describe('テーブル DL', () => {
  it.todo('DL0 パスの id が正の整数でない → 404')
  it.todo('DL1 ボディが契約に合わない → 400 invalid_body')
  it.todo('DL2 無い・もう消した → 404')
  it.todo('DL3 版が違う → 409')
  it.todo('DL4 消す → 200・version + 1・履歴 delete・一覧と検索と詳細から消え、タグと関連の行は残る')
})
