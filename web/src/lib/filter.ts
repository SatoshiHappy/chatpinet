// 一覧の絞り込み(見た目.md の「画面: 一覧とレコード」の絞り込み): モジュール・条件(全部に当てはまるもの = and の葉の並び)・並び。
// 当てた絞り込みは URL の ?f= に置く(戻る・開き直しで残る)。条件の形と、どの対象にどの演算子を使えるかの正本は データモデル §2.8・テーブル OT(検査はサーバー)。
// OR と入れ子は作らない(利用者「OR の出し方は作らない」)。保存条件がそれを持つときは、絞り込みに読み込まず、条件の無い形から始める
import type { Body, Res } from '../../shared/contracts'
import { archivedLabel, displayValue, type Field, TRISTATE_LABELS } from './vals'
import type { SavedSearch } from './saved-search'

type QueryBody = Body<'POST /api/records/query'>
type Node = QueryBody['condition']['children'][number]
/** 葉(グループでない節) */
export type Leaf = Exclude<Node, { children: unknown }>
export type Module = Res<'GET /api/modules'>['modules'][number]
type Tag = Res<'GET /api/tags'>['tags'][number]
export type SortDirection = NonNullable<QueryBody['sortDirection']>

export type Filter = { moduleId: number | null; leaves: Leaf[]; sortField: string | null; sortDirection: SortDirection }

/** 何も絞らない形(並びの既定 = 直した日の新しい順 = 保存条件の既定と同じ) */
export const emptyFilter = (moduleId: number | null): Filter => ({ moduleId, leaves: [], sortField: null, sortDirection: 'desc' })

/** 条件の対象の種類(テーブル OT の行ごと)。tag と words は対象を持たない葉 */
export type TargetKind = 'title' | 'body' | 'date' | 'text' | 'number' | 'tristate' | 'enum' | 'tag' | 'words'
export type Target = { key: string; label: string; kind: TargetKind; field?: Field }

/** 選べる対象(モジュールを選んでいれば有効なフィールドも。横断は共通の項目だけ)。関連は条件にできない(OT8) */
/** 題(どのモジュールにもある対象。対象の一覧の先頭) */
export const TITLE_TARGET: Target = { key: 'title', label: '題', kind: 'title' }

export function targetsOf(module: Module | undefined): [Target, ...Target[]] {
  const fields: Target[] = (module?.fields ?? [])
    .filter((f) => !f.archived && f.type !== 'relation')
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map((f) => ({ key: String(f.id), label: f.label, kind: kindOf(f), field: f }))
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

function kindOf(f: Field): TargetKind {
  if (f.type === 'integer' || f.type === 'rating') return 'number'
  if (f.type === 'tristate' || f.type === 'enum') return f.type
  return 'text'
}

/** 対象の種類ごとの比べ方(テーブル OT の ○ の所だけ) */
type OpDef = { op: Leaf['op']; label: string }
export const OPS: Record<TargetKind, readonly [OpDef, ...OpDef[]]> = {
  title: [
    { op: 'contains', label: 'を含む' },
    { op: 'not_contains', label: 'を含まない' },
    { op: 'eq', label: 'と同じ' },
    { op: 'ne', label: 'と違う' },
  ],
  text: [
    { op: 'contains', label: 'を含む' },
    { op: 'not_contains', label: 'を含まない' },
    { op: 'eq', label: 'と同じ' },
    { op: 'ne', label: 'と違う' },
  ],
  body: [
    { op: 'contains', label: 'を含む' },
    { op: 'not_contains', label: 'を含まない' },
  ],
  date: [
    { op: 'gte', label: '以後' },
    { op: 'lte', label: '以前' },
  ],
  number: [
    { op: 'gte', label: '以上' },
    { op: 'lte', label: '以下' },
    { op: 'eq', label: 'と同じ' },
    { op: 'ne', label: 'と違う' },
  ],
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
}

/** 三値の葉で選べる状態(blank = 未記入) */
export const STATE_LABELS = { ...TRISTATE_LABELS, blank: '未記入' } as const

/** 葉の対象(フィールドの id・共通項目の名前・タグ・語) */
export function targetKeyOf(leaf: Leaf): string {
  if ('field' in leaf) return String(leaf.field)
  return leaf.op === 'text' ? 'words' : 'tag'
}

/** 条件の一覧に出す文(例: 地域 が 静岡・評価 以上 4)。対象が今のモジュールに無ければ「(読めない項目)」 */
export function leafText(leaf: Leaf, targets: readonly Target[], tags: readonly Tag[]): string {
  const target = targets.find((t) => t.key === targetKeyOf(leaf))
  const name = target?.label ?? '(読めない項目)'
  const op = target === undefined ? undefined : OPS[target.kind].find((o) => o.op === leaf.op)?.label
  switch (leaf.op) {
    case 'tag':
    case 'not_tag':
      return `タグ「${tags.find((t) => t.id === leaf.tagId)?.name ?? leaf.tagId}」${op ?? ''}`
    case 'text':
      return `どこかに「${leaf.value}」を含む`
    case 'state':
      return `${name} が ${leaf.states.map((s) => STATE_LABELS[s]).join('・')}`
    default: {
      const f = target?.field
      const value = f?.type === 'enum' ? displayValue(f, leaf.value) : f?.type === 'rating' ? `★${leaf.value}` : String(leaf.value)
      return target?.kind === 'enum' || target?.kind === 'number' || target?.kind === 'date' ? `${name} ${op ?? ''} ${value}` : `${name} が「${value}」${op ?? ''}`
    }
  }
}

/** 選択肢のラベル(廃止を添える) */
export const optionLabel = (o: Field['options'][number]) => archivedLabel(o)

/** 並べられる対象(共通項目と、text・integer・rating のフィールド = データモデル §2.8) */
export function sortTargetsOf(module: Module | undefined): { key: string | null; label: string }[] {
  const fields = (module?.fields ?? []).filter((f) => !f.archived && (f.type === 'text' || f.type === 'integer' || f.type === 'rating'))
  return [{ key: null, label: '直した日' }, { key: 'created_at', label: '作った日' }, { key: 'title', label: '題' }, ...fields.map((f) => ({ key: String(f.id), label: f.label }))]
}

/** 条件で探す体 */
export function queryOfFilter(f: Filter, limit: number): QueryBody {
  return {
    ...(f.moduleId === null ? {} : { moduleId: f.moduleId }),
    condition: { op: 'and', children: f.leaves },
    ...(f.sortField === null ? {} : { sortField: f.sortField }),
    sortDirection: f.sortDirection,
    limit,
  }
}

/** 保存条件から絞り込みを作る(根が and で、子が全部葉のときだけ条件を読む。そうでなければ条件の無い形) */
export function filterOfSaved(saved: SavedSearch): Filter {
  const flat = saved.condition.op === 'and' && saved.condition.children.every((c) => !('children' in c))
  return { moduleId: saved.moduleId, leaves: flat ? (saved.condition.children as Leaf[]) : [], sortField: saved.sortField, sortDirection: saved.sortDirection }
}

/** 絞り込みを当てた一覧の URL(何も絞らず並びも既定なら ?f= を付けない) */
export function filterPath(f: Filter): string {
  const base = f.moduleId === null ? '/all' : `/m/${f.moduleId}`
  if (f.leaves.length === 0 && f.sortField === null && f.sortDirection === 'desc') return base
  return `${base}?${new URLSearchParams({ f: JSON.stringify({ l: f.leaves, s: f.sortField, d: f.sortDirection }) })}`
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const COMPARE = new Set(['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'contains', 'not_contains'])

/** 葉の形か(画面が読むキーがそろっているか。グループ = OR・入れ子は葉でない)。値が使えるかの検査はサーバー */
function isLeaf(x: unknown): x is Leaf {
  if (!isObject(x) || 'children' in x || typeof x.op !== 'string') return false
  if (x.op === 'state') return (typeof x.field === 'number' || typeof x.field === 'string') && Array.isArray(x.states) && x.states.every((s) => s in STATE_LABELS)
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
