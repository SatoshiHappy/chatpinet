// v1(運用中の Django 版)の書き出し(JSONL 6 つ。v1 の chatpinet/backup.py の export_to_dir)を、新しい方の表の行に変える(データモデル §4)。
// DB に触れない純粋な関数で、スクリプト(index.mjs)と結合テスト(test/import-v1.test.ts)が同じものを使う。
// v1 の値は全部、API と同じ検査(shared/field-types.ts の型の表と、契約の形)に通し、通らない値と、検査で値が変わる値(前後の空白など)は
// 行を作らずに一覧で返す(呼び手は一覧が空でなければ取り込みファイルを作らない = §4「通らない値は止めて一覧を出す」)。
// 移すときに変えるもの・足すもの・捨てるもの(どれも新しい方の API が書くときと同じ形にする):
// - 名前 → id(モジュール・ブロック・フィールド・タグ。enum の値は選択肢の行の id = §4)
// - 選択肢の行: v1 の enum の { choices } と、レコードに残っていて今の選択肢に無い値(廃止した選択肢 = §4。archived_at は取り込みの時刻)。
//   id はフィールドの id の順・並びの順に 1 から振り、created_at・updated_at はフィールドのもの。config は { multiple: false }(v1 は複数を選べない)
// - 時刻は toISOString の形(新しい方はミリ秒まで持つので、v1 のマイクロ秒は切る)
// - 未記入: 値の null・空の補足はキーを消す(§2 の 6・VL18)。同じタグの名前は 1 つにまとめる(VL20)。モジュールとフィールドの説明は空
// - 履歴: レコードごとに version 1・import の 1 行(時刻は取り込みの時刻)。id はレコードの id の順に 1 から。レコードの version は 1 にする
// - 捨てるもの: レコードの持ち主(§3)。保存条件は条件木の形が決まるまで移さず、件数だけ返す(引き継ぎ_4A)
// レコードは id の順に見る(振る選択肢と履歴の id が records.jsonl の行の並びによらない)
import { z } from 'zod'
import { contracts, lineShapes } from '../../shared/contracts'
import { revisionSnapshot } from '../../shared/contracts/snapshot'
import { NOTE_MAX, TAG_NAME_MAX, TAGS_MAX, tagName, validNote, validValue, type FieldConfig, type FieldType } from '../../shared/field-types'

export const V1_FILES = ['modules', 'blocks', 'fields', 'tags', 'records', 'saved_searches'] as const
export type V1FileName = (typeof V1_FILES)[number]
/** ファイルの名前(拡張子 .jsonl を除く)→ 中身の文字 */
export type V1Files = Record<V1FileName, string>

export type Row = Record<string, string | number | null>
/** 表の名前 → 行(列の名前 → 値) */
export type TableRows = Record<string, Row[]>
export type Issue = { at: string; message: string }
/** issues が空のときだけ tables を使う。保存条件は条件木の形が決まるまで移さず、件数だけ返す(引き継ぎ_4A) */
export type Converted = { tables: TableRows; issues: Issue[]; savedSearches: number }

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
  saved_searches: z.record(z.string(), z.unknown()),
}
/** v1 の config(v1 の field_types.py: enum = { choices }・ほかは空) */
const v1EnumConfig = z.strictObject({ choices: z.array(z.string()).min(1) })
const v1EmptyConfig = z.strictObject({})

/** v1 の型(どれも新しい方の型の表にある。relation は v1 に無い) */
const V1_TYPES = new Set<string>(['text', 'integer', 'rating', 'tristate', 'enum'] satisfies FieldType[])

const recordBody = contracts['POST /api/modules/:moduleId/records'].body

type FieldInfo = { id: number; moduleId: number; type: string; config: FieldConfig; choices: string[] }

export function convertV1(files: V1Files, now: string): Converted {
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
  const tables = { module: rows(), block: rows(), field: rows(), field_option: rows(), tag: rows(), record: rows(), record_tag: rows(), record_revision: rows() } satisfies TableRows

  // ---- モジュール ----
  const moduleIds = new Map<string, number>()
  for (const { where, row } of lines('modules', v1Rows.modules)) {
    const okDef = passes(lineShapes.updateModule, { name: row.name, label: row.label, category: row.category, sortOrder: row.sort_order }, where)
    const archived = isoOrNull(row.archived_at, `${where}.archived_at`)
    const created = iso(row.created_at, `${where}.created_at`)
    const updated = iso(row.updated_at, `${where}.updated_at`)
    if (!okDef || archived === undefined || !created || !updated) continue
    moduleIds.set(row.name, row.id)
    tables.module.push({ id: row.id, name: row.name, label: row.label, description: '', category: row.category, sort_order: row.sort_order, archived_at: archived, created_at: created, updated_at: updated })
  }
  /** モジュールの中の名前のキー(ブロックとフィールド) */
  const key = (moduleId: number, name: string) => `${moduleId}\u0000${name}`
  const moduleOf = (name: string, where: string) => moduleIds.get(name) ?? bad(where, `モジュール ${name} が modules.jsonl に無い(か通らなかった)`)

  // ---- ブロック ----
  const blockIds = new Map<string, number>()
  for (const { where, row } of lines('blocks', v1Rows.blocks)) {
    const moduleId = moduleOf(row.module, `${where}.module`)
    const okDef = passes(lineShapes.updateBlock, { name: row.name, sortOrder: row.sort_order }, where)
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
    const okDef = passes(lineShapes.updateField, { name: row.name, label: row.label, sortOrder: row.sort_order, listOrder: row.list_order }, where)
    const okType = V1_TYPES.has(row.type) || fail(`${where}.type`, `型 ${row.type} は移せない`)
    const okConfig = okType && passes(row.type === 'enum' ? v1EnumConfig : v1EmptyConfig, row.config, `${where}.config`)
    const choices = (row.type === 'enum' && okConfig && v1EnumConfig.safeParse(row.config).data?.choices) || []
    const okChoices = choices.every((label, i) => passes(lineShapes.newOption, { label }, `${where}.config.choices[${i}]`))
    const archived = isoOrNull(row.archived_at, `${where}.archived_at`)
    const created = iso(row.created_at, `${where}.created_at`)
    const updated = iso(row.updated_at, `${where}.updated_at`)
    if (moduleId === null || blockId === undefined || !okDef || !okConfig || !okChoices || archived === undefined || !created || !updated) continue
    const config: FieldConfig = row.type === 'enum' ? { multiple: false } : {}
    const info: FieldInfo = { id: row.id, moduleId, type: row.type, config, choices }
    fields.set(key(moduleId, row.name), info)
    if (row.type === 'enum') enumFields.push({ info, created, updated })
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
      if (archived && !passes(lineShapes.newOption, { label }, `records.jsonl の値(フィールド ${info.id} の今の選択肢に無い値)`)) return
      byLabel.set(label, nextOption)
      tables.field_option.push({ id: nextOption, field_id: info.id, label, sort_order: i + 1, archived_at: archived ? now : null, created_at: created, updated_at: updated })
      nextOption++
    })
    optionIds.set(info.id, byLabel)
    optionIdSets.set(info.id, new Set(byLabel.values()))
  }

  // ---- レコード(移した時点の内容で、履歴を version 1・import の 1 行) ----
  let nextRevision = 1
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
    const snapshot = revisionSnapshot.parse({ title: row.title, body: row.body, vals, notes, tagIds: recordTagIds, refs: [] })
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

  return { tables, issues, savedSearches: lines('saved_searches', v1Rows.saved_searches).length }
}
