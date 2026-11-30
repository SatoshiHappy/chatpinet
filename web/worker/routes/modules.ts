// モジュールとフィールドの定義(スライス 0 は足すだけ。直す・廃止・並び替えはスライス 1)
import { nowIso } from '../../shared/dates'
import { route } from '../http/define'
import { allFields, allModules, fieldsOfModule, insertField, insertModule, moduleById, moduleByName } from '../db/modules'
import { ok, transact, transactOk } from '../db/run'

export const moduleRoutes = [
  route('GET /api/modules', (c) => {
    const { modules, fields } = transactOk(c.get('db'), (t) => ({ modules: t.all(allModules()), fields: t.all(allFields()) }))
    return ok({
      modules: modules.map((m) => ({
        id: m.id,
        name: m.name,
        label: m.label,
        description: m.description,
        archived: m.archived_at !== null,
        fields: fields
          .filter((f) => f.module_id === m.id)
          .map((f) => ({ id: f.id, name: f.name, label: f.label, description: f.description, type: f.type, archived: f.archived_at !== null })),
      })),
    })
  }),

  // 名前は廃止したものを含めて重ならない(データモデル §2 の 5。廃止したものと同じ名前は足さず、廃止を戻す)
  route('POST /api/modules', (c, { body }) =>
    transact(c.get('db'), (t) => {
      if (t.first(moduleByName(body.name))) return t.refuse('duplicate_name')
      const [meta] = t.run(insertModule({ name: body.name, label: body.label, description: body.description ?? '' }, nowIso()))
      return ok({ id: meta.lastRowId })
    }),
  ),

  route('POST /api/modules/:moduleId/fields', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      if (!t.first(moduleById(params.moduleId))) return t.refuse('not_found')
      if (t.all(fieldsOfModule(params.moduleId)).some((f) => f.name === body.name)) return t.refuse('duplicate_name')
      const [meta] = t.run(insertField(params.moduleId, { name: body.name, label: body.label, description: body.description ?? '', type: body.type }, nowIso()))
      return ok({ id: meta.lastRowId })
    }),
  ),
]
