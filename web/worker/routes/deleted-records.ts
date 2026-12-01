// 消したレコードを探す(データモデル §2.14)。MCP の list_deleted_records が呼び、AI は見つけた id で list_revisions と restore_record を呼ぶ(戻すのは AI からだけ = 要求 §3)
import { splitTerms } from '../../shared/normalize'
import { route } from '../http/define'
import { deletedRecordsCount, deletedRecordsPage } from '../db/deleted-records'
import { ok, transactOk } from '../db/run'

export const deletedRecordRoutes = [
  route('GET /api/deleted-records', (c, { query }) => {
    const moduleId = query.moduleId === undefined ? null : Number(query.moduleId)
    const terms = JSON.stringify(query.q === undefined ? [] : splitTerms(query.q))
    const limit = query.limit === undefined ? 50 : Number(query.limit)
    const offset = query.offset === undefined ? 0 : Number(query.offset)
    const { total, rows } = transactOk(c.get('db'), (t) => ({
      total: t.first(deletedRecordsCount(moduleId, terms))?.n ?? 0,
      rows: t.all(deletedRecordsPage(moduleId, terms, limit, offset)),
    }))
    return ok({ total, records: rows.map((r) => ({ id: r.id, moduleId: r.module_id, title: r.title, deletedAt: r.deleted_at })) })
  }),
]
