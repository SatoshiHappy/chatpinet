// v1(運用中の Django 版)の書き出し(JSONL 6 つ。v1 の chatpinet/backup.py の export_to_dir)を、新しい方の表の行に変える(データモデル §4)。
// DB に触れない純粋な関数で、スクリプト(index.mjs)と結合テスト(test/import-v1.test.ts)が同じものを使う。
// v1 の値は全部、API と同じ検査(shared/field-types.ts の型の表と、契約の形)に通し、通らない値と、検査で値が変わる値(前後の空白など)は
// 行を作らずに一覧で返す(呼び手は一覧が空でなければ取り込みファイルを作らない = §4「通らない値は止めて一覧を出す」)。
// 移すときに変えるもの・足すもの・捨てるもの(どれも新しい方の API が書くときと同じ形にする):
// - 名前 → id(モジュール・ブロック・フィールド・タグ。enum の値は選択肢の行の id = §4)
// - 選択肢の行: v1 の enum の { choices } と、レコードに残っていて今の選択肢に無い値(廃止した選択肢 = §4。archived_at は取り込みの時刻)。
//   id はフィールドの id の順・並びの順に 1 から振り、created_at・updated_at はフィールドのもの。config は { multiple: false }(v1 は複数を選べない)
// - 時刻は toISOString の形(新しい方はミリ秒まで持つので、v1 のマイクロ秒は切る)
// - 未記入: 値の null・空の補足はキーを消す(§2 の 6・VL18)。同じタグの名前は 1 つにまとめる(VL20)。モジュールとフィールドの説明は空・モジュールのマーク(icon・color)・行の形(row_layout)・単位と短い名前・選択肢の色は null(v1 に無い)
// - 履歴: レコードごとに version 1・import の 1 行(時刻は取り込みの時刻)。id はレコードの id の順に 1 から。レコードの version は 1 にする
// - 保存条件: 条件木と sort_field の名前を id に直し(enum の値は選択肢の id・タグは id)、API と同じ形(shapes.newSavedSearch)とテーブル CD
//   (worker/services/condition.ts の conditionIssues)を通す。日付の葉と home_count 51 以上は止める(§4)。持ち主は v1 のユーザー名 → メール
//   (owners。スクリプトの --owner)で user の行を作って付ける(メールはリポジトリに書かない)
// - 捨てるもの: レコードの持ち主(§3)
// レコードは id の順に見る(振る選択肢と履歴の id が records.jsonl の行の並びによらない)
import { z } from 'zod'
import { contracts, shapes } from '../../shared/contracts'
import { nameOf } from '../../worker/db/users'
import { conditionIssues, type ConditionField } from '../../worker/services/condition'
import { revisionSnapshot, snapshotLabels } from '../../shared/contracts/snapshot'
import { FIELD_TYPE_NAMES, NOTE_MAX, TAG_NAME_MAX, TAGS_MAX, tagName, validNote, validValue, type FieldConfig, type FieldType } from '../../shared/field-types'

export const V1_FILES = ['modules', 'blocks', 'fields', 'tags', 'records', 'saved_searches'] as const
export type V1FileName = (typeof V1_FILES)[number]
/** ファイルの名前(拡張子 .jsonl を除く)→ 中身の文字 */
export type V1Files = Record<V1FileName, string>

export type Row = Record<string, string | number | null>
/** 表の名前 → 行(列の名前 → 値) */
export type TableRows = Record<string, Row[]>
export type Issue = { at: string; message: string }
/** issues が空のときだけ tables を使う */
export type Converted = { tables: TableRows; issues: Issue[] }
/** v1 のユーザー名 → 新しい方のメール(保存条件の持ち主) */
export type Owners = Readonly<Record<string, string>>

// ---- v1 の行の形(backup.py の _export_* と同じキー) ----
const v1Id = z.number().int().positive()
const int = z.number().int()
const at = z.string()
const v1Rows = {
  modules: z.strictObject({ id: v1Id, name: z.string(), label: z.string(), category: z.string(), sort_order: int, archived_at: at.nullable(), created_at: at, updated_at: at }),
  blocks: z.strictObject({ id: v1Id, module: z.string(), name: z.string(), sort_order: int, created_at: at, updated_at: at }),
  fields: z.strictObject({
    id: v1Id,
    module: z.string(),
    name: z.string(),
    label: z.string(),
    type: z.string(),
    config: z.record(z.string(), z.unknown()),
    block: z.string(),
    sort_order: int,
    list_order: int.nullable(),
    archived_at: at.nullable(),
    created_at: at,
    updated_at: at,
  }),
  tags: z.strictObject({ id: v1Id, name: z.string(), created_at: at, updated_at: at }),
  records: z.strictObject({
    id: v1Id,
    module: z.string(),
    owner: z.string(),
    title: z.string(),
    body: z.string(),
    tags: z.array(z.string()),
    values: z.record(z.string(), z.unknown()),
    notes: z.record(z.string(), z.unknown()),
    version: int,
    deleted_at: at.nullable(),
    created_at: at,
    updated_at: at,
  }),
  saved_searches: z.strictObject({
    id: v1Id,
    owner: z.string(),
    name: z.string(),
    module: z.string().nullable(),
    condition: z.unknown(),
    sort_field: z.string(),
    sort_direction: z.enum(['asc', 'desc']),
    show_on_home: z.boolean(),
    home_count: int,
    sort_order: int,
    created_at: at,
    updated_at: at,
  }),
}
/** v1 の条件木の葉のうち、フィールドを指すもの(v1 の condition.py) */
const V1_FIELD_OPS = new Set(['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'contains', 'not_contains', 'state'])
/** 新しい方のメール(user の CHECK と同じく小文字) */
const email = z.string().regex(/^[^\s@]+@[^\s@]+$/).refine((e) => e === e.toLowerCase(), '小文字で書く')
/** v1 の config(v1 の field_types.py: enum = { choices }・ほかは空。整理で直した decimal・date も空) */
const v1EnumConfig = z.strictObject({ choices: z.array(z.string()).min(1) })
const v1EmptyConfig = z.strictObject({})

/** 受ける型: 型の表の relation のほか全部(v1 の型と、取り込む前の整理で直した型 = decimal・date。値は同じ検査を通す = §4)。relation は移せない(v1 に無い) */
const IMPORTABLE_TYPES = new Set<string>(FIELD_TYPE_NAMES.filter((t) => t !== 'relation'))
const isImportableType = (t: string): t is FieldType => IMPORTABLE_TYPES.has(t)

const recordBody = contracts['POST /api/modules/:moduleId/records'].body

type FieldInfo = { id: number; moduleId: number; name: string; label: string; type: FieldType; config: FieldConfig; choices: string[] }

export function convertV1(files: V1Files, now: string, owners: Owners = {}): Converted {
  const issues: Issue[] = []
  const fail = (where: string, message: string): false => (issues.push({ at: where, message }), false)
  const bad = (where: string, message: string): null => (fail(where, message), null)

  /** 検査に通り、通した後も値が同じなら true(変わる値 = 前後の空白など、も止める) */
  const passes = (schema: z.ZodType, value: unknown, where: string): boolean => {
    const r = schema.safeParse(value)
    if (!r.success) return fail(where, r.error.issues.map((i) => `${i.path.join('.') || '値'}: ${i.message}`).join('; '))
    if (JSON.stringify(r.data) !== JSON.stringify(value)) return fail(where, '検査で値が変わる(前後の空白など)')
    return true
  }
  /** v1 の時刻(時差つきの ISO 8601)を同じ時刻の toISOString にする */
  const iso = (value: string, where: string): string | null =>
    /(?:Z|[+-]\d\d:\d\d)$/.test(value) && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : bad(where, `時刻として読めない: ${value}`)
  const isoOrNull = (value: string | null, where: string): string | null | undefined => (value === null ? null : (iso(value, where) ?? undefined))

  /** JSONL を行の形に通す(空の行は飛ばす = v1 の取り込みと同じ) */
  function lines<S extends z.ZodType>(name: V1FileName, schema: S): { where: string; row: z.output<S> }[] {
    const out: { where: string; row: z.output<S> }[] = []
    files[name].split('\n').forEach((text, i) => {
      const where = `${name}.jsonl:${i + 1}`
      if (text.trim() === '') return
      let json: unknown
      try {
        json = JSON.parse(text)
      } catch {
        return bad(where, 'JSON として読めない')
      }
      const r = schema.safeParse(json)
      if (!r.success) return bad(where, `v1 の行の形と違う: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`)
      out.push({ where, row: r.data })
    })
    return out
  }

  const rows = (): Row[] => []
  const tables = {
    module: rows(),
    block: rows(),
    field: rows(),
    field_option: rows(),
    tag: rows(),
    record: rows(),
    record_tag: rows(),
    record_revision: rows(),
    user: rows(),
    saved_search: rows(),
  } satisfies TableRows

  // ---- モジュール ----
  const moduleIds = new Map<string, number>()
  for (const { where, row } of lines('modules', v1Rows.modules)) {
    const okDef = passes(shapes.updateModule, { name: row.name, label: row.label, category: row.category, sortOrder: row.sort_order }, where)
    const archived = isoOrNull(row.archived_at, `${where}.archived_at`)
    const created = iso(row.created_at, `${where}.created_at`)
    const updated = iso(row.updated_at, `${where}.updated_at`)
    if (!okDef || archived === undefined || !created || !updated) continue
    moduleIds.set(row.name, row.id)
    tables.module.push({ id: row.id, name: row.name, label: row.label, description: '', category: row.category, icon: null, color: null, row_layout: null, sort_order: row.sort_order, archived_at: archived, created_at: created, updated_at: updated })
  }
  /** モジュールの中の名前のキー(ブロックとフィールド) */
  const key = (moduleId: number, name: string) => `${moduleId}\u0000${name}`
  const moduleOf = (name: string, where: string) => moduleIds.get(name) ?? bad(where, `モジュール ${name} が modules.jsonl に無い(か通らなかった)`)

  // ---- ブロック ----
  const blockIds = new Map<string, number>()
  for (const { where, row } of lines('blocks', v1Rows.blocks)) {
    const moduleId = moduleOf(row.module, `${where}.module`)
    const okDef = passes(shapes.updateBlock, { name: row.name, sortOrder: row.sort_order }, where)
    const created = iso(row.created_at, `${where}.created_at`)
    const updated = iso(row.updated_at, `${where}.updated_at`)
    if (moduleId === null || !okDef || !created || !updated) continue
    blockIds.set(key(moduleId, row.name), row.id)
    tables.block.push({ id: row.id, module_id: moduleId, name: row.name, sort_order: row.sort_order, created_at: created, updated_at: updated })
  }

  // ---- フィールド(選択肢の行は、レコードの値を見た後に作る) ----
  const fields = new Map<string, FieldInfo>() // キー = モジュールの id + フィールドの name
  const enumFields: { info: FieldInfo; created: string; updated: string }[] = []
  for (const { where, row } of lines('fields', v1Rows.fields)) {
    const moduleId = moduleOf(row.module, `${where}.module`)
    const blockId = moduleId === null ? undefined : blockIds.get(key(moduleId, row.block))
    if (moduleId !== null && blockId === undefined) fail(`${where}.block`, `ブロック ${row.block} が blocks.jsonl に無い(か通らなかった)`)
    const okDef = passes(shapes.updateField, { name: row.name, label: row.label, sortOrder: row.sort_order, listOrder: row.list_order }, where)
    const type = isImportableType(row.type) ? row.type : null
    const okType = type !== null || fail(`${where}.type`, `型 ${row.type} は移せない`)
    const okConfig = okType && passes(type === 'enum' ? v1EnumConfig : v1EmptyConfig, row.config, `${where}.config`)
    const choices = (type === 'enum' && okConfig && v1EnumConfig.safeParse(row.config).data?.choices) || []
    const okChoices = choices.every((label, i) => passes(shapes.newOption, { label }, `${where}.config.choices[${i}]`))
    const archived = isoOrNull(row.archived_at, `${where}.archived_at`)
    const created = iso(row.created_at, `${where}.created_at`)
    const updated = iso(row.updated_at, `${where}.updated_at`)
    if (type === null || moduleId === null || blockId === undefined || !okDef || !okConfig || !okChoices || archived === undefined || !created || !updated) continue
    const config: FieldConfig = type === 'enum' ? { multiple: false } : {}
    const info: FieldInfo = { id: row.id, moduleId, name: row.name, label: row.label, type, config, choices }
    fields.set(key(moduleId, row.name), info)
    if (type === 'enum') enumFields.push({ info, created, updated })
    tables.field.push({
      id: row.id,
      module_id: moduleId,
      block_id: blockId,
      name: row.name,
      label: row.label,
      description: '',
      type: row.type,
      config: JSON.stringify(config),
      sort_order: row.sort_order,
      list_order: row.list_order,
      unit: null,
      short_label: null,
      archived_at: archived,
      created_at: created,
      updated_at: updated,
    })
  }

  // ---- タグ ----
  const tagIds = new Map<string, number>()
  for (const { where, row } of lines('tags', v1Rows.tags)) {
    const okName = tagName(row.name) === row.name || fail(`${where}.name`, `タグの名前に使えない(空・カンマ・前後の空白・${TAG_NAME_MAX + 1} 文字以上): ${row.name}`)
    const created = iso(row.created_at, `${where}.created_at`)
    const updated = iso(row.updated_at, `${where}.updated_at`)
    if (!okName || !created || !updated) continue
    tagIds.set(row.name, row.id)
    tables.tag.push({ id: row.id, name: row.name, created_at: created, updated_at: updated })
  }

  // ---- 選択肢: 今の選択肢を行にし、レコードに残っていて今の選択肢に無い文字は廃止した選択肢の行にする(§4。値を失わない) ----
  const records = lines('records', v1Rows.records).sort((a, b) => a.row.id - b.row.id) // 振る id をファイルの並びによらせない
  const extras = new Map<number, string[]>() // フィールドの id → 今の選択肢に無い値(レコードの id の順に出た順)
  for (const { row } of records) {
    const moduleId = moduleIds.get(row.module)
    if (moduleId === undefined) continue
    for (const [name, value] of Object.entries(row.values)) {
      const f = fields.get(key(moduleId, name))
      if (f?.type !== 'enum' || typeof value !== 'string' || f.choices.includes(value)) continue
      const list = extras.get(f.id) ?? []
      if (!list.includes(value)) list.push(value)
      extras.set(f.id, list)
    }
  }
  // 保存条件の enum の一致・一致しないの値も、今の選択肢に無ければ廃止した選択肢にする(§4。レコードの値の後に足す)
  const savedSearches = lines('saved_searches', v1Rows.saved_searches).sort((a, b) => a.row.id - b.row.id)
  for (const { row } of savedSearches) {
    const moduleId = row.module === null ? undefined : moduleIds.get(row.module)
    if (moduleId === undefined) continue
    for (const leaf of v1Leaves(row.condition)) {
      const f = typeof leaf.field === 'string' ? fields.get(key(moduleId, leaf.field)) : undefined
      if (f?.type !== 'enum' || (leaf.op !== 'eq' && leaf.op !== 'ne') || typeof leaf.value !== 'string' || f.choices.includes(leaf.value)) continue
      const list = extras.get(f.id) ?? []
      if (!list.includes(leaf.value)) list.push(leaf.value)
      extras.set(f.id, list)
    }
  }
  const optionIds = new Map<number, Map<string, number>>() // フィールドの id → ラベル → 選択肢の id
  const optionIdSets = new Map<number, ReadonlySet<number>>() // フィールドの id → 選択肢の id(値の検査に渡す)
  let nextOption = 1
  for (const { info, created, updated } of enumFields.sort((a, b) => a.info.id - b.info.id)) {
    const byLabel = new Map<string, number>()
    const extra = extras.get(info.id) ?? []
    const labels = [...info.choices.map((label) => ({ label, archived: false })), ...extra.map((label) => ({ label, archived: true }))]
    labels.forEach(({ label, archived }, i) => {
      // 同じラベルは 1 つのフィールドに 2 つ置けない(テーブル DF の DF3)。一覧に出して止める
      if (byLabel.has(label)) return void fail(`fields.jsonl(フィールド ${info.id})`, `選択肢「${label}」が重なっている`)
      if (archived && !passes(shapes.newOption, { label }, `records.jsonl の値(フィールド ${info.id} の今の選択肢に無い値)`)) return
      byLabel.set(label, nextOption)
      tables.field_option.push({ id: nextOption, field_id: info.id, label, color: null, sort_order: i + 1, archived_at: archived ? now : null, created_at: created, updated_at: updated })
      nextOption++
    })
    optionIds.set(info.id, byLabel)
    optionIdSets.set(info.id, new Set(byLabel.values()))
  }

  // ---- レコード(移した時点の内容で、履歴を version 1・import の 1 行) ----
  let nextRevision = 1
  // 履歴に写す名前(§2 の 10。フィールドの id は全部のモジュールで重ならず、snapshotLabels が使ったものだけを選ぶ)
  const labelDefs = {
    fields: [...fields.values()],
    options: [...optionIds.values()].flatMap((byLabel) => [...byLabel].map(([label, id]) => ({ id, label }))),
    tags: [...tagIds].map(([name, id]) => ({ id, name })),
  }
  for (const { where, row } of records) {
    const moduleId = moduleOf(row.module, `${where}.module`)
    const okBody = passes(recordBody, { title: row.title, body: row.body, vals: {}, tags: row.tags }, where)
    const deleted = isoOrNull(row.deleted_at, `${where}.deleted_at`)
    const created = iso(row.created_at, `${where}.created_at`)
    const updated = iso(row.updated_at, `${where}.updated_at`)
    if (moduleId === null) continue
    let okValues = true
    const vals: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(row.values)) {
      const f = fields.get(key(moduleId, name))
      if (!f) {
        okValues = fail(`${where}.values.${name}`, 'そのモジュールのフィールドに無い(か通らなかった)')
        continue
      }
      if (value === null) continue // 未記入(§2 の 6)
      const stored = f.type === 'enum' ? (typeof value === 'string' ? optionIds.get(f.id)?.get(value) : undefined) : value
      if (stored === undefined || !validValue(f.type, f.config, stored, { optionIds: optionIdSets.get(f.id) ?? new Set() })) okValues = fail(`${where}.values.${name}`, `型 ${f.type} の値に合わない: ${JSON.stringify(value)}`)
      else vals[String(f.id)] = stored
    }
    const notes: Record<string, string> = {}
    for (const [name, value] of Object.entries(row.notes)) {
      const f = fields.get(key(moduleId, name))
      if (!f) okValues = fail(`${where}.notes.${name}`, 'そのモジュールのフィールドに無い(か通らなかった)')
      else if (value === null || value === '') continue // 空はキーを消す(VL18)
      else if (validNote(value)) notes[String(f.id)] = value
      else okValues = fail(`${where}.notes.${name}`, `補足は ${NOTE_MAX.toLocaleString('en-US')} 文字までの文字`)
    }
    const recordTagIds: number[] = []
    for (const name of new Set(row.tags)) {
      const id = tagIds.get(name)
      if (id === undefined) okValues = fail(`${where}.tags`, `タグ ${name} が tags.jsonl に無い(か通らなかった)`)
      else recordTagIds.push(id)
    }
    if (recordTagIds.length > TAGS_MAX) okValues = fail(`${where}.tags`, `タグは ${TAGS_MAX} 個まで(${recordTagIds.length} 個)`)
    if (!okBody || !okValues || deleted === undefined || !created || !updated) continue

    recordTagIds.sort((a, b) => a - b)
    tables.record.push({ id: row.id, module_id: moduleId, title: row.title, body: row.body, vals: JSON.stringify(vals), notes: JSON.stringify(notes), version: 1, deleted_at: deleted, created_at: created, updated_at: updated })
    for (const tagId of recordTagIds) tables.record_tag.push({ record_id: row.id, tag_id: tagId })
    const content = revisionSnapshot.parse({ title: row.title, body: row.body, vals, notes, tagIds: recordTagIds, refs: [] })
    const snapshot = { ...content, labels: snapshotLabels(content, labelDefs) }
    tables.record_revision.push({
      id: nextRevision++,
      record_id: row.id,
      version: 1,
      action: 'import',
      snapshot: JSON.stringify(snapshot),
      user_id: null,
      via: 'import',
      client: null,
      created_at: now,
      updated_at: now,
    })
  }

  // ---- 保存条件(名前を id に直し、API と同じ形とテーブル CD を通す = §4) ----
  const fieldsById = new Map<number, ConditionField & { moduleId: number }>()
  for (const f of fields.values()) fieldsById.set(f.id, { moduleId: f.moduleId, type: f.type, optionIds: optionIdSets.get(f.id) ?? new Set() })
  const allTagIds = new Set(tagIds.values())
  const userIds = new Map<string, number>() // メール → user の id
  const namesOfUser = new Set<string>() // メール + 名前(テーブル SS の SS3 = 同じユーザーの中で名前が重ならない。v1 の別の持ち主を同じメールにしたときに重なりうる)
  for (const { where, row } of savedSearches) {
    const ownerEmail = Object.hasOwn(owners, row.owner) ? owners[row.owner] : undefined
    const okOwner = ownerEmail === undefined ? fail(`${where}.owner`, `持ち主 ${row.owner} のメールが無い(--owner ${row.owner}=<メール> で渡す)`) : passes(email, ownerEmail, `${where}.owner`)
    const moduleId = row.module === null ? null : moduleOf(row.module, `${where}.module`)
    if (row.module !== null && moduleId === null) continue
    const condition = toNewCondition(row.condition, moduleId, `${where}.condition`)
    const sortField = toNewSortField(row.sort_field, moduleId, `${where}.sort_field`)
    const created = iso(row.created_at, `${where}.created_at`)
    const updated = iso(row.updated_at, `${where}.updated_at`)
    if (condition === null || sortField === null || !okOwner || ownerEmail === undefined || !created || !updated) continue
    const body = { name: row.name, moduleId, condition, sortField, sortDirection: row.sort_direction, showOnHome: row.show_on_home, homeCount: row.home_count, sortOrder: row.sort_order }
    if (!passes(shapes.newSavedSearch, body, where)) continue
    const parsed = shapes.newSavedSearch.parse(body) // 上の passes で通った形(値は変わらない)
    const fieldsOfModule = new Map([...fieldsById].filter(([, f]) => f.moduleId === moduleId))
    const cd = conditionIssues(parsed.condition, sortField, { fields: fieldsOfModule, tagIds: allTagIds })
    if (cd.length > 0) {
      for (const i of cd) fail(`${where}.${i.path}`, `条件木の検査(テーブル CD)に通らない: ${i.reason}`)
      continue
    }
    const nameKey = `${ownerEmail}\u0000${parsed.name}`
    if (namesOfUser.has(nameKey)) {
      fail(`${where}.name`, `${ownerEmail} の保存条件に同じ名前 ${parsed.name} がある(--owner で同じメールにした持ち主どうしで重なる)`)
      continue
    }
    namesOfUser.add(nameKey)
    let userId = userIds.get(ownerEmail)
    if (userId === undefined) {
      userId = userIds.size + 1
      userIds.set(ownerEmail, userId)
      tables.user.push({ id: userId, email: ownerEmail, name: nameOf(ownerEmail), created_at: now, updated_at: now })
    }
    tables.saved_search.push({
      id: row.id,
      user_id: userId,
      name: parsed.name,
      module_id: moduleId,
      condition: JSON.stringify(condition),
      sort_field: sortField,
      sort_direction: row.sort_direction,
      show_on_home: row.show_on_home ? 1 : 0,
      home_count: row.home_count,
      sort_order: row.sort_order,
      created_at: created,
      updated_at: updated,
    })
  }

  /** v1 の条件木(名前)→ 新しい方の条件木(id)。直せない葉は一覧に出して null。形の誤りは後の検査(契約の形)が出す */
  function toNewCondition(node: unknown, moduleId: number | null, where: string): unknown {
    let ok = true
    const walk = (n: unknown, path: string): unknown => {
      if (typeof n !== 'object' || n === null) return n
      const o = n as Record<string, unknown>
      if (Array.isArray(o.children)) return { ...o, children: o.children.map((c, i) => walk(c, `${path}.children.${i}`)) }
      if (o.op === 'tag' || o.op === 'not_tag') {
        const id = typeof o.value === 'string' ? tagIds.get(o.value) : undefined
        if (id === undefined) return (ok = fail(path, `タグ ${String(o.value)} が tags.jsonl に無い(か通らなかった)`))
        const { value: _value, ...rest } = o
        return { ...rest, tagId: id }
      }
      if (typeof o.op !== 'string' || !V1_FIELD_OPS.has(o.op) || typeof o.field !== 'string') return n
      // 日付の葉は止める(v1 は UTC の時刻、新しい方は日本時間の日で比べ、同じ値で結果が変わる = §4)
      if (o.field === 'created_at' || o.field === 'updated_at') return (ok = fail(path, '日付の葉は移さない(移し方を利用者に聞く = データモデル §4)'))
      if (o.field === 'title' || o.field === 'body') return n
      const f = moduleId === null ? undefined : fields.get(key(moduleId, o.field))
      if (!f) return (ok = fail(`${path}.field`, `フィールド ${o.field} が${moduleId === null ? '横断の保存条件では使えない' : 'そのモジュールに無い(か通らなかった)'}`))
      // enum の一致・一致しないの値だけを選択肢の id にする(ほかの演算子はテーブル CD が op_not_allowed で断る)
      if (f.type === 'enum' && (o.op === 'eq' || o.op === 'ne') && typeof o.value === 'string') {
        const optionId = optionIds.get(f.id)?.get(o.value)
        if (optionId === undefined) return (ok = fail(`${path}.value`, `選択肢 ${o.value} が無い`))
        return { ...o, field: f.id, value: optionId }
      }
      return { ...o, field: f.id }
    }
    const out = walk(node, where)
    return ok ? out : null
  }
  /** v1 の sort_field(共通項目か、フィールドの名前)→ 新しい方(共通項目か、フィールドの id の 10 進の文字) */
  function toNewSortField(v: string, moduleId: number | null, where: string): string | null {
    if (v === 'title' || v === 'created_at' || v === 'updated_at') return v
    const f = moduleId === null ? undefined : fields.get(key(moduleId, v))
    return f ? String(f.id) : bad(where, `並びのフィールド ${v} が${moduleId === null ? '横断の保存条件では使えない' : 'そのモジュールに無い(か通らなかった)'}`)
  }

  return { tables, issues }
}

/** v1 の条件木の葉(フィールドを指すもの。形が崩れた所は飛ばす = 後の検査が出す) */
function v1Leaves(node: unknown): { op: unknown; field: unknown; value: unknown }[] {
  if (typeof node !== 'object' || node === null) return []
  const o = node as Record<string, unknown>
  if (Array.isArray(o.children)) return o.children.flatMap(v1Leaves)
  return [{ op: o.op, field: o.field, value: o.value }]
}
