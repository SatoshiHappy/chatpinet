// レコードを書いた後(作る・直す・複製・消す)の読み直し。クエリのキーは契約の鍵と値(src/lib/queries.ts と同じ)
import type { QueryClient } from '@tanstack/react-query'

/**
 * records = レコードの読み(書いたレコードと、指される側の一覧が変わる関連の指す先)を無効にし、出ているものを読み直す。
 * except = 読み直さないレコード(消したもの。読み直すと 404 を出す)。
 * list = そのモジュールの一覧の読み直し(今の画面に出ていないので既定では読み直されず、戻ると古い一覧が出るため、出ていなくても読み直す)。
 * 検索と条件で探す(ホームのウィジェット・保存条件を当てた一覧)は読み直しを始めるだけ(待つ呼び手はいない)。呼び手は移る先の画面に要るものだけを待つ
 */
export function refreshAfterWrite(client: QueryClient, moduleId: number, except?: number) {
  void client.invalidateQueries({ queryKey: ['GET /api/search'], refetchType: 'all' })
  // 条件で探すは出ている画面の分だけ読み直す(出ていない分は古い目じるしだけ付け、次に開いたときに読む)
  void client.invalidateQueries({ queryKey: ['POST /api/records/query'] })
  return {
    records: client.invalidateQueries({ queryKey: ['GET /api/records/:recordId'], predicate: (q) => q.queryKey[1] !== except }),
    list: client.invalidateQueries({ queryKey: ['GET /api/modules/:moduleId/records', moduleId], refetchType: 'all' }),
  }
}
