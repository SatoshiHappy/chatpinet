// メモの Markdown(見た目.md の表 MD)。レコードの画面を作るときに it.todo を本当のテストに替え、scripts/pending-rows.txt から行を消す
import { describe, it } from 'vitest'

describe('表 MD メモの Markdown', () => {
  it.todo('MD1 見出し・段落・箇条書き・番号の箇条書き・引用・太字・斜体・コード・区切りの線・表 / 描く(見出しは本文より少し大きく、段は上の「字」の段の中)')
  it.todo('MD2 1 つの改行 / 改行のまま(v1 の本文は Markdown でない字なので、段落にまとめない)')
  it.todo('MD3 リンク・URL の字(http・https・mailto) / リンク(別のタブで開く)')
  it.todo('MD4 それ以外の URL(javascript:・data: など)のリンク / リンクにせず字のまま')
  it.todo('MD5 HTML のタグ / 描かず、字のまま出す')
  it.todo('MD6 画像 / 読み込まず、代わりの字のリンクにする(外のサイトを開いただけで読まない)')
})
