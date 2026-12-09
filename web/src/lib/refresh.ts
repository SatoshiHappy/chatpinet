// レコードを書いた後(作る・直す・複製・消す)の読み直し。クエリのキーは契約の鍵と値(src/lib/queries.ts と同じ)
import type { QueryClient } from '@tanstack/react-query'

/**
 * records = レコードの読み(書いたレコードと、指される側の一覧が変わる関連の指す先)を無効にし、出ているものを読み直す。
 * except = 読み直さないレコード(消したもの。読み直すと 404 を出す)。
 * list = そのモジュールの一覧の読み直し(今の画面に出ていないので既定では読み直されず、戻ると古い一覧が出るため、出ていなくても読み直す)。
 * query = 条件で探す(ホームのウィジェット・保存条件と絞り込みを当てた一覧・横断の一覧)の、出ている画面の分の読み直し(出ていない分は古い目じるしだけ付け、次に開いたときに読む)。
 * search = 検索の結果の、出ている画面の分の読み直し(検索の結果の画面の行の長押しで消したときに待つ。出ていない語の結果は裏で読み直し、待たない)。
 * 呼び手は移る先・今の画面に要るものだけを待つ
 */
function refreshSearch(client: QueryClient) {
  // 出ていない語の結果も裏で読み直す(戻ったときに消したレコードを出さない)。待つのは出ている画面の分だけ
  void client.refetchQueries({ queryKey: ['GET /api/search'], type: 'inactive' })
  return client.invalidateQueries({ queryKey: ['GET /api/search'] })
}

export function refreshAfterWrite(client: QueryClient, moduleId: number, except?: number) {
  return {
    search: refreshSearch(client),
    query: client.invalidateQueries({ queryKey: ['POST /api/records/query'] }),
    records: client.invalidateQueries({ queryKey: ['GET /api/records/:recordId'], predicate: (q) => q.queryKey[1] !== except }),
    list: client.invalidateQueries({ queryKey: ['GET /api/modules/:moduleId/records', moduleId], refetchType: 'all' }),
  }
}
