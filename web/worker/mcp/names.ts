// MCP の名前と API の id の行き来(データモデル §2.14・テーブル MN)。MCP は名前で受けて名前で返し、フィールドと選択肢の id を AI に見せない。
// 候補(一覧・断りの detail)に出すのは有効なものだけ(廃止は候補から外す = テーブル VS)。定義を直すツールだけが廃止したものを名前で受ける(廃止をやめるため)
import type { Res } from '../../shared/contracts'
import type { SnapshotLabels } from '../../shared/contracts/snapshot'
import { layoutFieldIds, type RowItem } from '../../shared/row-layout'
import type { InvalidRecordsDetail, InvalidValueDetail, UnknownFieldDetail } from '../../shared/errors'
import { tagName } from '../../shared/field-types'
import { must, unreachable } from '../../shared/must'
import { normalizeText } from '../../shared/normalize'
import { pathOf } from '../../shared/contracts/paths'
import { isOk, refuse, type ApiError, type Call, type Reply } from './call'

type Modules = Res<'GET /api/modules'>['modules']
export type Mod = Modules[number]
export type Field = Mod['fields'][number]

/** API の誤りの応答を、名前に直して断る(MN11) */
function refuseApi(defs: Defs | null, r: Reply): never {
  const body = r.body as ApiError
  refuse(body.error, defs === null ? body.detail : defs.namedDetail(body.error, body.detail), hintOf(body.error))
}

/**
 * タグの名前(前後の空白を除く = VL20)→ id(使っていないタグも引く)。無い名前があれば、レコードに付いているタグの名前の一覧を付けて断る(MN9)
 */
export async function tagIdsOf(call: Call, raw: readonly string[]): Promise<number[]> {
  const tags = okBody<Res<'GET /api/tags'>>(null, await call(pathOf('GET /api/tags', {}))).tags
  const byName = new Map(tags.map((t) => [t.name, t.id]))
  const names = raw.map((n) => tagName(n) ?? n)
  const unknown = [...new Set(names)].filter((n) => !byName.has(n))
  if (unknown.length > 0) refuse('unknown_tag', { unknown, tags: tags.filter((t) => t.used).map((t) => t.name) }, 'tags の名前から選び直す')
  return names.map((n) => must(byName.get(n), '無い名前は断った'))
}

/** 成功の応答の体を返す(誤りなら名前に直して断る) */
export function okBody<T>(defs: Defs | null, r: Reply): T {
  if (!isOk(r)) refuseApi(defs, r)
  return r.body as T
}

const HINTS: Partial<Record<string, string>> = {
  version_conflict: '読んだ後にレコードが変わった。get_record(消したレコードは list_revisions)で今の version を読み直し、内容を確かめてからやり直す',
  unknown_field: 'フィールドを足さず、fields の中から同じ意味のものを選び直す。どれにも当たらない値は本文(body)に書く。足すのは利用者が頼んだときだけ(add_field)',
  duplicate_name: '同じ名前が既にある(廃止した定義・どのレコードにも付いていないタグを含む)。定義なら、足さずに update_* で archived: false にして使う。タグの改名なら、merge_tags でその名前のタグにまとめる',
  invalid_condition:
    'detail の issues の path(条件木の中の葉の場所か sortField)を、reason に合わせて直す(unknown_field = そのモジュールに無いフィールド・unknown_tag = 無いタグ・op_not_allowed = その型に使えない演算子か並べられないフィールド・invalid_value = 型に合わない値)',
}
const hintOf = (error: string) => HINTS[error]

/** 定義の全部(GET /api/modules。廃止を含む)と、名前と id の対応 */
export class Defs {
  readonly modules: Modules
  private readonly fieldsById: Map<number, { field: Field; module: Mod }>
  private readonly modulesById: Map<number, Mod>

  constructor(modules: Modules) {
    this.modules = modules
    this.modulesById = new Map(modules.map((m) => [m.id, m]))
    this.fieldsById = new Map(modules.flatMap((m) => m.fields.map((f) => [f.id, { field: f, module: m }] as const)))
  }

  static async load(call: Call): Promise<Defs> {
    return new Defs(okBody<Res<'GET /api/modules'>>(null, await call(pathOf('GET /api/modules', {}))).modules)
  }

  moduleById(id: number): Mod {
    const m = this.modulesById.get(id)
    if (!m) throw new Error(`MCP: 定義に無いモジュールの id ${id}`)
    return m
  }
  fieldById(id: number | string): Field | undefined {
    return this.fieldsById.get(Number(id))?.field
  }

  /**
   * モジュールを名前で引く。archived = 廃止したものも受ける(MN2 = 定義を直すツール・list_deleted_records)。
   * 無ければ(MN1 は廃止も)候補の一覧を付けて断る
   */
  module(name: string, opts: { archived: boolean }): Mod {
    const m = this.modules.find((x) => x.name === name && (opts.archived || !x.archived))
    if (m) return m
    refuse(
      'unknown_module',
      { modules: this.modules.filter((x) => opts.archived || !x.archived).map((x) => ({ name: x.name, label: x.label, ...(x.archived ? { archived: true } : {}) })) },
      'modules の name から選び直す(list_modules で意味を確かめる)',
    )
  }

  /** 定義を直すツールのフィールド(MN4。廃止を含む)。無ければ廃止を含む一覧を付けて断る */
  definedField(m: Mod, name: string): Field {
    const f = m.fields.find((x) => x.name === name)
    if (f) return f
    refuse('unknown_field', { unknown: [name], fields: m.fields.map((x) => this.describeField(x)) })
  }

  /** 定義を AI に渡す形(名前で選べるようにする。有効な選択肢だけ) */
  describeField(f: Field) {
    const m = this.fieldsById.get(f.id)?.module
    const block = m?.blocks.find((b) => b.id === f.blockId)?.name
    return {
      name: f.name,
      label: f.label,
      description: f.description,
      type: f.type,
      ...(f.type === 'enum' || f.type === 'relation' ? { multiple: f.config.multiple === true } : {}),
      ...(f.type === 'relation' && f.config.targetModuleId !== undefined ? { targetModule: this.moduleById(f.config.targetModuleId).name } : {}),
      ...(f.type === 'enum' ? { options: f.options.filter((o) => !o.archived).map((o) => o.label) } : {}),
      ...(f.type === 'enum' && f.options.some((o) => !o.archived && o.color !== null)
        ? { optionColors: Object.fromEntries(f.options.filter((o) => !o.archived && o.color !== null).map((o) => [o.label, o.color])) }
        : {}),
      ...(f.unit === null ? {} : { unit: f.unit }),
      ...(f.shortLabel === null ? {} : { shortLabel: f.shortLabel }),
      ...(block === undefined ? {} : { block }),
      ...(f.archived ? { archived: true } : {}),
    }
  }
  activeFields(m: Mod) {
    return m.fields.filter((f) => !f.archived)
  }
  describeModule(m: Mod) {
    return {
      name: m.name,
      label: m.label,
      description: m.description,
      category: m.category,
      ...(m.icon === null ? {} : { icon: m.icon }),
      ...(m.color === null ? {} : { color: m.color }),
      ...(m.rowLayout === null ? {} : { rowLayout: { lines: m.rowLayout.lines.map((line) => line.map((item) => this.rowItemName(item))) } }),
      ...this.archivedInLayout(m),
      ...(m.archived ? { archived: true } : {}),
      fields: this.activeFields(m).map((f) => this.describeField(f)),
    }
  }

  /** 行の形の項目を名前で(update_module の rowLayout と同じ形) */
  rowItemName(item: RowItem): string | { range: [string, string] } {
    const nameOf = (id: number) => this.fieldsById.get(id)?.field.name ?? String(id)
    return 'field' in item ? nameOf(item.field) : { range: [nameOf(item.range[0]), nameOf(item.range[1])] }
  }
  /** 行の形が指す廃止したフィールド(候補の fields から外れるので、名前・ラベル・型を別に返す = データモデル §2.24) */
  private archivedInLayout(m: Mod) {
    const ids = new Set(m.rowLayout === null ? [] : layoutFieldIds(m.rowLayout))
    const gone = m.fields.filter((f) => f.archived && ids.has(f.id))
    return gone.length === 0 ? {} : { rowLayoutArchivedFields: gone.map((f) => ({ name: f.name, label: f.label, type: f.type, archived: true })) }
  }
  /** 行の形の項目を id で(無い名前は unknown_field。廃止したフィールドも受ける = テーブル LY の LY7) */
  rowItem(m: Mod, item: string | { range: [string, string] }): RowItem {
    return typeof item === 'string' ? { field: this.definedField(m, item).id } : { range: [this.definedField(m, item.range[0]).id, this.definedField(m, item.range[1]).id] }
  }

  /** 名前と型の付いた、合わなかったフィールド(invalid_value の detail) */
  invalidField(f: Field) {
    return { field: f.name, type: f.type, ...(f.type === 'enum' ? { options: f.options.filter((o) => !o.archived).map((o) => o.label) } : {}) }
  }

  /** API の断りの detail を名前に直す(id を AI に見せない) */
  namedDetail(error: string, detail: unknown): unknown {
    if (detail === undefined) return undefined
    if (error === 'unknown_field') {
      const d = detail as UnknownFieldDetail
      // fields はそのモジュールのフィールドの全部(API の形)。その 1 つからモジュールを引き、有効なものを名前で出す
      const first = d.fields[0] as { id?: number } | undefined
      const m = first?.id === undefined ? undefined : this.fieldsById.get(first.id)?.module
      return { unknown: d.unknown, fields: m ? this.activeFields(m).map((f) => this.describeField(f)) : [] }
    }
    if (error === 'invalid_value') {
      const d = detail as InvalidValueDetail
      return { fields: d.fieldIds.map((k) => this.fieldById(k)).flatMap((f) => (f ? [this.invalidField(f)] : [])), tags: d.tags }
    }
    if (error === 'invalid_records') {
      const d = detail as InvalidRecordsDetail
      return { records: d.records.map((r) => ({ index: r.index, error: r.error, ...(r.detail === undefined ? {} : { detail: this.namedDetail(r.error, r.detail) }) })) }
    }
    return detail
  }
}

// ---- レコードの値(§2.14: 値は型ごとの JSON。enum = 選択肢のラベル・relation = 指す先のレコードの id) ----

/** AI から受ける値。null = そのキーを消す */
type NamedValues = Record<string, unknown>
type NamedNotes = Record<string, string | null>
/** API の形に直した値(キーはフィールドの id) */
export type IdContent = { vals: Record<string, unknown>; refs: Record<string, unknown[]>; notes: Record<string, unknown> }
type Converted = { ok: true; value: IdContent } | { ok: false; error: 'unknown_field' | 'invalid_value'; detail: unknown }

/**
 * 名前の値を id の値に直す(レコードを書くツール)。断りの優先順: フィールド(MN3。無い・廃止 → 有効なフィールドの一覧)→ 選択肢(MN5。無い・廃止 → 有効なラベルの一覧)。
 * 同じ種類の誤りは全部まとめる。型の検査は API に任せる(値の検査を 1 か所に保つ = データモデル §2 の 7)
 */
export function toIds(defs: Defs, m: Mod, values: NamedValues, notes: NamedNotes): Converted {
  const active = new Map(defs.activeFields(m).map((f) => [f.name, f]))
  const unknown = [...new Set([...Object.keys(values), ...Object.keys(notes)])].filter((k) => !active.has(k))
  if (unknown.length > 0) return { ok: false, error: 'unknown_field', detail: { unknown, fields: defs.activeFields(m).map((f) => defs.describeField(f)) } }

  const out: IdContent = { vals: {}, refs: {}, notes: {} }
  const badOptions: Field[] = []
  for (const [name, v] of Object.entries(values)) {
    const f = active.get(name) as Field
    const key = String(f.id)
    switch (f.type) {
      case 'relation':
        out.refs[key] = v === null ? [] : Array.isArray(v) ? v : [v]
        break
      case 'enum': {
        if (v === null) {
          out.vals[key] = null
          break
        }
        const ids = enumIds(f, v)
        if (ids === null) badOptions.push(f)
        else out.vals[key] = ids
        break
      }
      case 'text':
      case 'integer':
      case 'rating':
      case 'decimal':
      case 'date':
      case 'tristate':
        out.vals[key] = v
        break
      default:
        unreachable(f.type)
    }
  }
  if (badOptions.length > 0) return { ok: false, error: 'invalid_value', detail: { fields: badOptions.map((f) => defs.invalidField(f)), tags: [] } }
  for (const [name, v] of Object.entries(notes)) out.notes[String((active.get(name) as Field).id)] = v
  return { ok: true, value: out }
}

/** enum のラベル(multiple はラベルの配列)を有効な選択肢の id に直す。直せなければ null(MN5) */
function enumIds(f: Field, v: unknown): number | number[] | null {
  const byLabel = new Map(f.options.filter((o) => !o.archived).map((o) => [o.label, o.id]))
  const one = (x: unknown) => (typeof x === 'string' ? (byLabel.get(x) ?? null) : null)
  if (f.config.multiple === true) {
    if (!Array.isArray(v)) return null
    const ids = v.map(one)
    return ids.every((x) => x !== null) ? (ids as number[]) : null
  }
  return one(v)
}

/** 書くツールの断り(toIds の結果) */
export function idsOrRefuse(defs: Defs, m: Mod, values: NamedValues, notes: NamedNotes): IdContent {
  const r = toIds(defs, m, values, notes)
  if (!r.ok) refuse(r.error, r.detail, hintOf(r.error))
  return r.value
}

/** withArchived = 廃止したフィールドも出す(履歴)。labels = 書いた時の名前(履歴の snapshot の labels。無ければ今の名前 = データモデル §2 の 10) */
type Opts = { withArchived: boolean; labels?: SnapshotLabels }
const labelName = (f: Field, labels: SnapshotLabels | undefined) => labels?.fields[String(f.id)]?.name ?? f.name

/**
 * id の値を名前の値に直す(読むツール)。廃止したフィールドは既定では出さない(VS4)。
 * 選んである選択肢は廃止でもラベルを出す(VS6)。relation は refs から足す
 */
export function toNames(defs: Defs, vals: Record<string, unknown>, refs: readonly { fieldId: number; recordId: number }[], opts: Opts) {
  const shown = (f: Field | undefined): f is Field => f !== undefined && (opts.withArchived || !f.archived)
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(vals)) {
    const f = defs.fieldById(k)
    if (!shown(f)) continue
    out[labelName(f, opts.labels)] = nameValue(f, v, opts.labels)
  }
  for (const r of refs) {
    const f = defs.fieldById(r.fieldId)
    if (!shown(f)) continue
    const n = labelName(f, opts.labels)
    // 自分のキーだけを読む(name が constructor などでも Object の持つものを読まない)
    out[n] = f.config.multiple === true ? [...(Object.hasOwn(out, n) ? (out[n] as number[]) : []), r.recordId] : r.recordId
  }
  return out
}

/** 読むツールに出す値(enum は選択肢の id をラベルに。ほかはそのまま) */
function nameValue(f: Field, v: unknown, labels: SnapshotLabels | undefined): unknown {
  switch (f.type) {
    case 'enum':
      return optionLabels(f, v, labels)
    case 'text':
    case 'integer':
    case 'rating':
    case 'decimal':
    case 'date':
    case 'tristate':
    case 'relation': // vals に入らない(refs から足す)
      return v
    default:
      return unreachable(f.type)
  }
}

const optionLabels = (f: Field, v: unknown, labels: SnapshotLabels | undefined) => {
  const label = (id: unknown) => labels?.options[String(id)] ?? f.options.find((o) => o.id === id)?.label ?? id
  return Array.isArray(v) ? v.map(label) : label(v)
}

/** 補足(キーはフィールドの id)を名前に直す(廃止したフィールドの補足は opts で決める = VS4) */
export function notesToNames(defs: Defs, notes: Record<string, string>, opts: Opts) {
  return Object.fromEntries(
    Object.entries(notes).flatMap(([k, v]) => {
      const f = defs.fieldById(k)
      return f && (opts.withArchived || !f.archived) ? [[labelName(f, opts.labels), v]] : []
    }),
  )
}

/** 足すフィールドと名前か表示名が似ている既にあるフィールド(要求 R9。正規化して片方がもう片方を含む) */
export function similarFields(defs: Defs, m: Mod, name: string, label: string) {
  const norm = (s: string) => normalizeText(s).replace(/[\s_]/g, '')
  const mine = [norm(name), norm(label)].filter((s) => s.length >= 2)
  return m.fields
    .filter((f) => f.name !== name && [norm(f.name), norm(f.label)].some((s) => s.length >= 2 && mine.some((x) => x.includes(s) || s.includes(x))))
    .map((f) => defs.describeField(f))
}
