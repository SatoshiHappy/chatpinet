// モジュール・ブロック・フィールド・選択肢の定義(テーブル DF)。結果の優先順は表の列の左から: パスの id と体(worker/http/define.ts)→ 対象 → 名前 → 指す先
import { nowIso } from '../../shared/dates'
import { route } from '../http/define'
import {
  allBlocks,
  allFields,
  allModules,
  allOptions,
  blockById,
  blocksOfModule,
  fieldById,
  fieldsOfModule,
  insertBlock,
  insertField,
  insertModule,
  insertOption,
  moduleById,
  moduleByName,
  optionById,
  optionsOfField,
  updateBlock,
  updateField,
  updateModule,
  updateOption,
} from '../db/modules'
import { ok, transact, transactOk } from '../db/run'
import { fieldView, optionsByField, rowLayoutOf } from '../services/fields'
import { unitOrShortLabelMisplaced } from '../../shared/field-types'
import { layoutProblem } from '../../shared/row-layout'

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
        icon: m.icon,
        color: m.color,
        rowLayout: rowLayoutOf(m),
        sortOrder: m.sort_order,
        archived: m.archived_at !== null,
        blocks: blocks.filter((b) => b.module_id === m.id).map((b) => ({ id: b.id, name: b.name, sortOrder: b.sort_order })),
        fields: fields.filter((f) => f.module_id === m.id).map((f) => fieldView(f, options.get(f.id) ?? [])),
      })),
    })
  }),

  // 名前は廃止したものを含めて重ならない(データモデル §2 の 5。廃止したものと同じ名前は足さず、廃止をやめる)
  route('POST /api/modules', (c, { body }) =>
    transact(c.get('db'), (t) => {
      if (t.first(moduleByName(body.name))) return t.refuse('duplicate_name')
      const [meta] = t.run(insertModule({ name: body.name, label: body.label, description: body.description ?? '', category: body.category ?? '', icon: body.icon ?? null, color: body.color ?? null }, nowIso()))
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

  // 直すは省いたキーを変えない。名前の重なりは自分を除いて見る(DF3)
  route('PATCH /api/modules/:moduleId', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      const m = t.first(moduleById(params.moduleId))
      if (!m) return t.refuse('not_found') // DF2
      const same = body.name === undefined ? null : t.first(moduleByName(body.name))
      if (same && same.id !== m.id) return t.refuse('duplicate_name') // DF3
      // テーブル LY の LY3〜LY6(行の形のフィールドがそのモジュールのものか。廃止を含む = LY7)
      const problem = body.rowLayout == null ? null : layoutProblem(body.rowLayout, t.all(fieldsOfModule(m.id)))
      // 理由(LY3〜LY6)を detail に添える(AI が直す所を選べるように)
      if (problem !== null) return t.refuse('invalid_value', { rowLayout: problem })
      const now = nowIso()
      t.run(
        updateModule(
          {
            id: m.id,
            name: keep(body.name, m.name),
            label: keep(body.label, m.label),
            description: keep(body.description, m.description),
            category: keep(body.category, m.category),
            icon: keep(body.icon, m.icon),
            color: keep(body.color, m.color),
            row_layout: body.rowLayout === undefined ? m.row_layout : body.rowLayout === null ? null : JSON.stringify(body.rowLayout),
            sort_order: keep(body.sortOrder, m.sort_order),
            archived_at: nextArchivedAt(m.archived_at, body.archived, now),
          },
          now,
        ),
      )
      return ok({ id: m.id }) // DF5
    }),
  ),

  route('POST /api/modules/:moduleId/blocks', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      if (!t.first(moduleById(params.moduleId))) return t.refuse('not_found') // DF2
      if (t.all(blocksOfModule(params.moduleId)).some((b) => b.name === body.name)) return t.refuse('duplicate_name') // DF3
      const [meta] = t.run(insertBlock(params.moduleId, body.name, nowIso()))
      return ok({ id: meta.lastRowId }) // DF5
    }),
  ),

  route('PATCH /api/blocks/:blockId', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      const b = t.first(blockById(params.blockId))
      if (!b) return t.refuse('not_found') // DF2
      if (body.name !== undefined && t.all(blocksOfModule(b.module_id)).some((x) => x.id !== b.id && x.name === body.name)) return t.refuse('duplicate_name') // DF3
      t.run(updateBlock({ id: b.id, name: keep(body.name, b.name), sort_order: keep(body.sortOrder, b.sort_order) }, nowIso()))
      return ok({ id: b.id }) // DF5
    }),
  ),

  // 型と config は契約に無い(変えられない定義 = データモデル §2 の 8。送れば DF1)
  route('PATCH /api/fields/:fieldId', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      const f = t.first(fieldById(params.fieldId))
      if (!f) return t.refuse('not_found') // DF2
      if (body.name !== undefined && t.all(fieldsOfModule(f.module_id)).some((x) => x.id !== f.id && x.name === body.name)) return t.refuse('duplicate_name') // DF3
      // DF4: 置くブロックはそのモジュールのもの(null = ブロックの外)
      if (body.blockId != null && t.first(blockById(body.blockId))?.module_id !== f.module_id) return t.refuse('invalid_value')
      // DF4: 単位と短い名前を使わない型に書く
      if (unitOrShortLabelMisplaced(f.type, body)) return t.refuse('invalid_value')
      const now = nowIso()
      t.run(
        updateField(
          {
            id: f.id,
            name: keep(body.name, f.name),
            label: keep(body.label, f.label),
            description: keep(body.description, f.description),
            block_id: keep(body.blockId, f.block_id),
            sort_order: keep(body.sortOrder, f.sort_order),
            list_order: keep(body.listOrder, f.list_order),
            unit: keep(body.unit, f.unit),
            short_label: keep(body.shortLabel, f.short_label),
            archived_at: nextArchivedAt(f.archived_at, body.archived, now),
          },
          now,
        ),
      )
      return ok({ id: f.id }) // DF5
    }),
  ),

  route('POST /api/fields/:fieldId/options', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      const f = t.first(fieldById(params.fieldId))
      if (!f) return t.refuse('not_found') // DF2
      if (t.all(optionsOfField(f.id)).some((o) => o.label === body.label)) return t.refuse('duplicate_name') // DF3
      if (f.type !== 'enum') return t.refuse('invalid_value') // DF4(選択肢を足せるのは enum だけ)
      const [meta] = t.run(insertOption(f.id, body.label, nowIso()))
      return ok({ id: meta.lastRowId }) // DF5
    }),
  ),

  route('PATCH /api/options/:optionId', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      const o = t.first(optionById(params.optionId))
      if (!o) return t.refuse('not_found') // DF2
      if (body.label !== undefined && t.all(optionsOfField(o.field_id)).some((x) => x.id !== o.id && x.label === body.label)) return t.refuse('duplicate_name') // DF3
      const now = nowIso()
      t.run(updateOption({ id: o.id, label: keep(body.label, o.label), color: keep(body.color, o.color), sort_order: keep(body.sortOrder, o.sort_order), archived_at: nextArchivedAt(o.archived_at, body.archived, now) }, now))
      return ok({ id: o.id }) // DF5
    }),
  ),
]

/** 直すの列の次の値: 省いた(undefined)= 今のまま。null を送れる列(block_id・list_order)も同じ規則 */
const keep = <T>(sent: T | undefined, current: T): T => (sent === undefined ? current : sent)

/** 廃止の列の次の値: true = 廃止(もう廃止なら時刻を変えない)・false = 廃止をやめる・省いた = そのまま。値とレコードには触れない(テーブル DF) */
const nextArchivedAt = (current: string | null, archived: boolean | undefined, now: string) => (archived === undefined ? current : archived ? (current ?? now) : null)
