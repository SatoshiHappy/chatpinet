// タグを直す(テーブル TG。データモデル §2.21)。1 つの tx で全部を書く
import { nowIso } from '../../shared/dates'
import { route } from '../http/define'
import { actorOf } from '../http/via'
import { transact } from '../db/run'
import { deleteTagIn, mergeTagsIn, renameTagIn } from '../services/tags'

export const tagRoutes = [
  route('PATCH /api/tags/:tagId', (c, { params, body }) => transact(c.get('db'), (t) => renameTagIn(t, params.tagId, body.name, nowIso()))),
  route('POST /api/tags/:tagId/merge', (c, { params, body }) => {
    const actor = actorOf(c)
    return transact(c.get('db'), (t) => mergeTagsIn(t, params.tagId, body.intoTagId, actor, nowIso()))
  }),
  route('DELETE /api/tags/:tagId', (c, { params }) => {
    const actor = actorOf(c)
    return transact(c.get('db'), (t) => deleteTagIn(t, params.tagId, actor, nowIso()))
  }),
]
