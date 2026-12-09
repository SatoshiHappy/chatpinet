// 一覧の絞り込み(見た目.md の「画面: 一覧とレコード」の絞り込み): モジュール・条件(全部に当てはまるもの = and の葉の並び)・並び。
// 当てた絞り込みは URL の ?f= に置く(戻る・開き直しで残る)。条件の形と、どの対象にどの演算子を使えるかの正本は データモデル §2.8・テーブル OT(検査はサーバー)。
// OR と入れ子は作らない(利用者「OR の出し方は作らない」)。保存条件がそれを持つときは、絞り込みに読み込まず、条件の無い形から始める
import type { Body, Res } from '../../shared/contracts'
import type { CONDITION_OPS, ConditionItem } from '../../shared/contracts/condition'
import { conditionTargetOf, isDay, isSortableType } from '../../shared/field-types'
import { decimalOf, displayValue, integerOf, numberShown, type Field, TRISTATE_LABELS, valueText } from './vals'
import { listPath, queryOf, type SavedSearch } from './saved-search'
import { unreachable } from '../../shared/must'

type QueryBody = Body<'POST /api/records/query'>
type Node = QueryBody['condition']['children'][number]
/** 葉(グループでない節) */
export type Leaf = Exclude<Node, { children: unknown }>
export type Module = Res<'GET /api/modules'>['modules'][number]
export type Tag = Res<'GET /api/tags'>['tags'][number]
type SortDirection = NonNullable<QueryBody['sortDirection']>

export type Filter = { moduleId: number | null; leaves: Leaf[]; sortField: string | null; sortDirection: SortDirection }

/** 何も絞らない形(並びの既定 = 直した日の新しい順 = 保存条件の既定と同じ) */
export const emptyFilter = (moduleId: number | null): Filter => ({ moduleId, leaves: [], sortField: null, sortDirection: 'desc' })

/** モジュールを選ぶ(替えたら条件と並びを始めに戻す = 表 FA の FA5。対象と並べられる項目がモジュールで変わるため) */
export const withModule = (f: Filter, moduleId: number | null): Filter => (moduleId === f.moduleId ? f : emptyFilter(moduleId))

/** 条件の対象の種類(テーブル OT の行ごと)。tag と words は対象を持たない葉 */
type TargetKind = Exclude<ConditionItem, 'title'> | 'tag' | 'words'
export type Target = { key: string; label: string; kind: TargetKind; field?: Field }

/** 題(どのモジュールにもある対象。対象の一覧の先頭。比べ方はテキストのフィールドと同じ) */
export const TITLE_TARGET: Target = { key: 'title', label: '題', kind: 'text' }

/** 選べる対象(モジュールを選んでいれば有効なフィールドも。横断は共通の項目だけ)。条件にできない型(関連 = OT8)は出さない */
export function targetsOf(module: Module | undefined): [Target, ...Target[]] {
  const fields: Target[] = (module?.fields ?? [])
    .filter((f) => !f.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .flatMap((f) => {
      const kind = conditionTargetOf(f.type) // 型の表 FIELD_TYPES の condition
      return kind === null ? [] : [{ key: String(f.id), label: f.label, kind, field: f }]
    })
  return [
    TITLE_TARGET,
    ...fields,
    { key: 'tag', label: 'タグ', kind: 'tag' },
    { key: 'body', label: 'メモ', kind: 'body' },
    { key: 'updated_at', label: '直した日', kind: 'date' },
    { key: 'created_at', label: '作った日', kind: 'date' },
    { key: 'words', label: 'どこかに語を含む', kind: 'words' },
  ]
}

/** 対象の種類ごとに出せる演算子 = 共通の表 CONDITION_OPS(テーブル OT)の一部(タグと語は対象を持たない葉) */
type AllowedOp<K extends TargetKind> = K extends ConditionItem ? (typeof CONDITION_OPS)[K][number] : K extends 'tag' ? 'tag' | 'not_tag' : 'text'
type OpDef<O extends Leaf['op'] = Leaf['op']> = { op: O; label: string }
const CONTAINS = [
  { op: 'contains', label: 'を含む' },
  { op: 'not_contains', label: 'を含まない' },
] as const
const EQ_NE = [
  { op: 'eq', label: 'と同じ' },
  { op: 'ne', label: 'と違う' },
] as const
const NUMBER_OPS = [{ op: 'gte', label: '以上' }, { op: 'lte', label: '以下' }, ...EQ_NE] as const
const DATE_OPS = [
  { op: 'gte', label: '以後' },
  { op: 'lte', label: '以前' },
] as const
/** 対象の種類ごとの比べ方。CONDITION_OPS に無い演算子を書くと型の検査が落ちる(画面は gt・lt を出さない = FV9) */
const OPS_BY_KIND = {
  // 題とテキストのフィールド
  text: [...CONTAINS, ...EQ_NE],
  body: CONTAINS,
  date: DATE_OPS,
  number: NUMBER_OPS,
  decimal: NUMBER_OPS, // FV10
  day: [...DATE_OPS, ...EQ_NE], // FV11
  tristate: [{ op: 'state', label: 'が次のどれか' }],
  enum: [
    { op: 'eq', label: 'が' },
    { op: 'ne', label: 'でない' },
  ],
  tag: [
    { op: 'tag', label: 'が付いている' },
    { op: 'not_tag', label: 'が付いていない' },
  ],
  words: [{ op: 'text', label: '' }],
} as const satisfies { [K in TargetKind]: readonly [OpDef<AllowedOp<K>>, ...OpDef<AllowedOp<K>>[]] }
export const OPS: Record<TargetKind, readonly [OpDef, ...OpDef[]]> = OPS_BY_KIND

/** 三値の葉で選べる状態(blank = 未記入) */
export const STATE_LABELS = { ...TRISTATE_LABELS, blank: '未記入' } as const

/** 葉の対象(フィールドの id・共通項目の名前・タグ・語) */
export function targetKeyOf(leaf: Leaf): string {
  if ('field' in leaf) return String(leaf.field)
  return leaf.op === 'text' ? 'words' : 'tag'
}

/** 直せる葉か(対象が今のモジュールで選べ、比べ方がその対象の選び欄にあるか。どちらかが無ければ外すことだけできる = 表 FV の FV9。API が受ける gt・lt は選び欄に無い) */
export const canEditLeaf = (leaf: Leaf, targets: readonly Target[]) =>
  targets.some((t) => t.key === targetKeyOf(leaf) && OPS[t.kind].some((o) => o.op === leaf.op))

/** 選び欄に無い比べ方の文(AI や前の画面が作った条件を一覧に出すため。日付は前後、数は大小) */
const OTHER_OPS: Partial<Record<Leaf['op'], { date: string; number: string }>> = { gt: { date: 'より後', number: 'より大きい' }, lt: { date: 'より前', number: 'より小さい' } }

/** 比べ方の文(選び欄の文。無ければ OTHER_OPS) */
function opLabel(kind: TargetKind, op: Leaf['op']): string | undefined {
  const picked = OPS[kind].find((o) => o.op === op)
  if (picked !== undefined) return picked.label
  return OTHER_OPS[op]?.[kind === 'date' || kind === 'day' ? 'date' : 'number']
}

/** 条件の段の下書き(対象・比べ方・値の欄の字・三値の状態) */
export type Draft = { key: string; op: Leaf['op']; text: string; states: (keyof typeof STATE_LABELS)[] }

/** 対象を選んだばかりの下書き(比べ方は先頭・値は空) */
export const freshDraft = (t: Target): Draft => ({ key: t.key, op: OPS[t.kind][0].op, text: '', states: [] })

export function draftOf(leaf: Leaf | undefined, targets: readonly Target[]): Draft {
  if (leaf === undefined) return freshDraft(targets[0] ?? TITLE_TARGET)
  const text = 'value' in leaf ? valueText(leaf.value) : 'tagId' in leaf ? String(leaf.tagId) : ''
  return { key: targetKeyOf(leaf), op: leaf.op, text, states: leaf.op === 'state' ? [...leaf.states] : [] }
}

/** 下書きを葉にする(値が足りなければ undefined = 「足す」を押せない。表 FV) */
export function leafOf(d: Draft, target: Target): Leaf | undefined {
  const text = d.text.trim()
  // 一致(eq・ne)は正規化しない完全一致なので、文字は前後の空白も残して送る(空白だけは送らない)
  const exact = d.op === 'eq' || d.op === 'ne' ? d.text : text
  switch (target.kind) {
    case 'tristate':
      return d.states.length === 0 ? undefined : { op: 'state', field: Number(target.key), states: d.states }
    case 'tag':
      return text === '' ? undefined : { op: d.op as 'tag' | 'not_tag', tagId: Number(text) }
    case 'words':
      return text === '' ? undefined : { op: 'text', value: text }
    case 'number':
    case 'enum':
    case 'decimal': {
      const value = (target.kind === 'decimal' ? decimalOf : integerOf)(text)
      return value === undefined ? undefined : ({ op: d.op, field: Number(target.key), value } as Leaf)
    }
    case 'date':
    case 'day': {
      const field = target.kind === 'day' ? Number(target.key) : target.key
      return isDay(text) ? ({ op: d.op, field, value: text } as Leaf) : undefined
    }
    case 'text':
    case 'body': {
      const field = target.field === undefined ? target.key : target.field.id
      return text === '' ? undefined : ({ op: d.op, field, value: exact } as Leaf)
    }
    default:
      return unreachable(target.kind)
  }
}

/** 条件の選び欄に出すタグ: 消していないレコードに付いたもの と、直す条件の今のタグ(表 FV の FV7。統合の元と削除したタグは出さない = テーブル TG) */
export const pickableTags = (tags: readonly Tag[], selected: string) => tags.filter((t) => t.used || String(t.id) === selected)

/** 値を「」で囲まず、比べ方の後に置く対象 */
const SPACED: ReadonlySet<TargetKind> = new Set(['enum', 'number', 'decimal', 'date', 'day'])

/** 条件の一覧に出す文(例: 地域 が 静岡・評価 以上 4)。対象が今のモジュールに無ければ「(読めない項目)」 */
export function leafText(leaf: Leaf, targets: readonly Target[], tags: readonly Tag[]): string {
  const target = targets.find((t) => t.key === targetKeyOf(leaf))
  const name = target?.label ?? '(読めない項目)'
  const op = target === undefined ? undefined : opLabel(target.kind, leaf.op)
  switch (leaf.op) {
    case 'tag':
    case 'not_tag':
      return `タグ「${tags.find((t) => t.id === leaf.tagId)?.name ?? leaf.tagId}」${op ?? ''}`
    case 'text':
      return `どこかに「${leaf.value}」を含む`
    case 'state':
      return `${name} が ${leaf.states.map((s) => STATE_LABELS[s]).join('・')}`
    default: {
      const value = leafValueText(target?.field, leaf.value)
      return target !== undefined && SPACED.has(target.kind) ? `${name} ${op ?? ''} ${value}` : `${name} が「${value}」${op ?? ''}`
    }
  }
}

/** 条件の値の見せ方(フィールドの型ごと。共通項目の値は字のまま) */
function leafValueText(f: Field | undefined, v: string | number): string {
  if (f === undefined) return valueText(v)
  switch (f.type) {
    case 'enum':
      return displayValue(f, v)
    case 'rating':
      return `★${v}`
    case 'integer':
    case 'decimal':
      return `${numberShown(f, v)}${f.unit ?? ''}`
    case 'text':
    case 'date':
    case 'tristate': // state の葉(ここには来ない)
    case 'relation': // 条件にできない(ここには来ない)
      return valueText(v)
    default:
      return unreachable(f.type)
  }
}

/** 並べられる対象(共通項目と、並べられる型のフィールド = データモデル §2.8・型の表 FIELD_TYPES の sortable) */
export function sortTargetsOf(module: Module | undefined): { key: string | null; label: string }[] {
  const fields = (module?.fields ?? []).filter((f) => !f.archived && isSortableType(f.type))
  return [{ key: null, label: '直した日' }, { key: 'created_at', label: '作った日' }, { key: 'title', label: '題' }, ...fields.map((f) => ({ key: String(f.id), label: f.label }))]
}

/** 絞り込みを保存条件の形にする(条件 = 葉を and で束ねる) */
export const savedOfFilter = (f: Filter) => ({ moduleId: f.moduleId, condition: { op: 'and' as const, children: f.leaves }, sortField: f.sortField, sortDirection: f.sortDirection })

/** 条件で探す体 */
export const queryOfFilter = (f: Filter, limit: number): QueryBody => queryOf(savedOfFilter(f), limit)

/** 保存条件から絞り込みを作る(根が and で、子が全部葉のときだけ条件を読む。そうでなければ条件の無い形)。並びの updated_at は既定(null)にそろえる(保存の API は省いた並びを updated_at で返す) */
export function filterOfSaved(saved: SavedSearch): Filter {
  const flat = saved.condition.op === 'and' && saved.condition.children.every((c) => !('children' in c))
  const sortField = saved.sortField === 'updated_at' ? null : saved.sortField
  return { moduleId: saved.moduleId, leaves: flat ? (saved.condition.children as Leaf[]) : [], sortField, sortDirection: saved.sortDirection }
}

/** 絞り込みを当てた一覧の URL(何も絞らず並びも既定なら ?f= を付けない) */
export function filterPath(f: Filter): string {
  const base = listPath(f.moduleId)
  if (f.leaves.length === 0 && f.sortField === null && f.sortDirection === 'desc') return base
  return `${base}?${new URLSearchParams({ f: JSON.stringify({ l: f.leaves, s: f.sortField, d: f.sortDirection }) })}`
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const COMPARE = new Set(['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'contains', 'not_contains'])

/** 葉の形か(画面が読むキーがそろっているか。グループ = OR・入れ子は葉でない)。値が使えるかの検査はサーバー */
function isLeaf(x: unknown): x is Leaf {
  if (!isObject(x) || 'children' in x || typeof x.op !== 'string') return false
  if (x.op === 'state') return (typeof x.field === 'number' || typeof x.field === 'string') && Array.isArray(x.states) && x.states.every((s) => typeof s === 'string' && Object.hasOwn(STATE_LABELS, s))
  if (x.op === 'tag' || x.op === 'not_tag') return typeof x.tagId === 'number'
  if (x.op === 'text') return typeof x.value === 'string'
  return COMPARE.has(x.op) && (typeof x.field === 'number' || typeof x.field === 'string') && (typeof x.value === 'string' || typeof x.value === 'number')
}

/** ?f= を読む(読めなければ undefined。葉の形だけを見て、値の検査はサーバー) */
export function readFilter(raw: string | null, moduleId: number | null): Filter | undefined {
  if (raw === null) return undefined
  try {
    const v = JSON.parse(raw) as { l?: unknown; s?: unknown; d?: unknown }
    if (!Array.isArray(v.l) || !v.l.every(isLeaf) || !(v.s === null || typeof v.s === 'string') || (v.d !== 'asc' && v.d !== 'desc')) return undefined
    return { moduleId, leaves: v.l, sortField: v.s, sortDirection: v.d }
  } catch {
    return undefined
  }
}
