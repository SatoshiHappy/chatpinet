// 履歴を見る・戻す(テーブル RS。データモデル §2 の 10・11)。消したレコードも読めて戻せる(要求 R3)
import { nowIso } from '../../shared/dates'
import { revisionSnapshot } from '../../shared/contracts/snapshot'
import { route } from '../http/define'
import { actorOf } from '../http/via'
import { recordById } from '../db/records'
import { revisionsOf } from '../db/revisions'
import { ok, transact } from '../db/run'
import { restoreRecord } from '../services/restore'

export const revisionRoutes = [
  route('GET /api/records/:recordId/revisions', (c, { params }) =>
    transact(c.get('db'), (t) => {
      const r = t.first(recordById(params.recordId))
      if (!r) return t.refuse('not_found')
      return ok({
        recordId: r.id,
        moduleId: r.module_id,
        version: r.version,
        deleted: r.deleted_at !== null,
        revisions: t.all(revisionsOf(r.id)).map((x) => ({
          version: x.version,
          action: x.action,
          snapshot: revisionSnapshot.parse(JSON.parse(x.snapshot)),
          userId: x.user_id,
          via: x.via,
          client: x.client,
          createdAt: x.created_at,
        })),
      })
    }),
  ),

  route('POST /api/records/:recordId/restore', (c, { params, body }) =>
    transact(c.get('db'), (t) => restoreRecord(t, { recordId: params.recordId, version: body.version, baseVersion: body.baseVersion }, actorOf(c), nowIso())),
  ),
]
