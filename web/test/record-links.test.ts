// データモデルのテーブル RD(GET /api/records/:recordId のつながり)。レコードの画面の共通の段で it.todo を本当のテストに替え、scripts/pending-rows.txt から行を消す
import { describe, it } from 'vitest'

describe('テーブル RD レコードのつながりを読む', () => {
  it.todo('RD1 指す先(refs) / 有効 / fieldId・recordId・moduleId・title・deleted = false・vals')
  it.todo('RD2 指す先(refs) / 削除 / 同じ形で deleted = true・vals = 空(VS8)')
  it.todo('RD3 指す側(referencedBy) / 有効 / fieldId・recordId・moduleId・title・vals')
  it.todo('RD4 指す側(referencedBy) / 削除 / 返さない(VS8)')
  it.todo(
    'RD5 どちらも / どれでも / vals は、そのレコードのモジュールの一覧の列(list_order のある有効なフィールド。relation を除く = VS3・VS4)の値だけ(形は §2 の 6 の vals)。モジュール・フィールドの廃止はこの API では除かない(画面が VS2 で添える)',
  )
})
