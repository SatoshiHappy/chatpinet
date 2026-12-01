// モジュールとフィールドの定義(テーブル DF。スライス 1 の共通の段は読む・モジュールを足す・フィールドを足すまで。直す・廃止・並び替え・ブロックと選択肢の API = 線 1A)
import { nowIso } from '../../shared/dates'
import { route } from '../http/define'
import { allBlocks, allFields, allModules, allOptions, blockById, fieldsOfModule, insertField, insertModule, insertOption, moduleById, moduleByName } from '../db/modules'
import { ok, transact, transactOk } from '../db/run'
import { fieldView, optionsByField } from '../services/fields'

export const moduleRoutes = [
  route('GET /api/modules', (c) => {
    // 廃止したものを含めて全部返す(どれを出すかは画面がテーブル VS で決める)
    const { modules, blocks, fields, options } = transactOk(c.get('db'), (t) => ({
      modules: t.all(allModules()),
      blocks: t.all(allBlocks()),
      fields: t.all(allFields()),
      options: optionsByField(t.all(allOptions())),
    }))
    return ok({
      modules: modules.map((m) => ({
        id: m.id,
        name: m.name,
        label: m.label,
        description: m.description,
        category: m.category,
        sortOrder: m.sort_order,
        archived: m.archived_at !== null,
        blocks: blocks.filter((b) => b.module_id === m.id).map((b) => ({ id: b.id, name: b.name, sortOrder: b.sort_order })),
        fields: fields.filter((f) => f.module_id === m.id).map((f) => fieldView(f, options.get(f.id) ?? [])),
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
      if (!t.first(moduleById(params.moduleId))) return t.refuse('not_found') // DF2
      if (t.all(fieldsOfModule(params.moduleId)).some((f) => f.name === body.name)) return t.refuse('duplicate_name') // DF3
      const labels = body.type === 'enum' ? (body.options ?? []) : []
      if (new Set(labels).size !== labels.length) return t.refuse('duplicate_name') // DF3(選択肢のラベル)
      // DF4: 置くブロックはそのモジュールのもの。関連の指す先のモジュールは在る(廃止を含む)
      if (body.blockId !== undefined && t.first(blockById(body.blockId))?.module_id !== params.moduleId) return t.refuse('invalid_value')
      if (body.type === 'relation' && !t.first(moduleById(body.config.targetModuleId))) return t.refuse('invalid_value')
      const now = nowIso()
      const [meta] = t.run(
        insertField(
          params.moduleId,
          { blockId: body.blockId ?? null, name: body.name, label: body.label, description: body.description ?? '', type: body.type, config: JSON.stringify(body.config ?? {}) },
          now,
        ),
      )
      for (const label of labels) t.run(insertOption(meta.lastRowId, label, now))
      return ok({ id: meta.lastRowId })
    }),
  ),
]
