// 条件木の検査(テーブル CD の CD2〜CD4。演算子と型の正本 = テーブル OT)と、条件で探す処理(テーブル QS。データモデル §2.8〜§2.11)。
// 検査は DB に触れない(呼び手が定義とタグを読んで ConditionContext を渡す。v1 の保存条件の取り込みも同じ関数を通す = §4)
import type { ConditionGroup, ConditionNode } from '../../shared/contracts/condition'
import type { InvalidConditionDetail } from '../../shared/errors'
import { normalizeText, splitTerms, TRIGRAM_MIN } from '../../shared/normalize'
import { fieldsOfModule, optionsOfModule } from '../db/modules'
import {
  dateCompareIds,
  existingTagIds,
  fieldCompareIds,
  fieldEqIds,
  fieldStateIds,
  fieldTextValues,
  populationIds,
  taggedIds,
  termLikeIds,
  termMatchIds,
  titleEqIds,
} from '../db/query'
import type { Tx } from '../db/run'

export type ConditionIssue = InvalidConditionDetail['issues'][number]
/** 検査に要るフィールド(廃止を含む = §2 の 9)。optionIds = enum の選択肢(廃止を含む) */
export type ConditionField = { type: string; optionIds: ReadonlySet<number> }
/** fields = 対象のモジュールのフィールド(横断なら空 = どのフィールドの id も CD2)。tagIds = 木の中のタグの id のうち、あるもの */
export type ConditionContext = { fields: ReadonlyMap<number, ConditionField>; tagIds: ReadonlySet<number> }

type Leaf = Exclude<ConditionNode, ConditionGroup>
type Op = Leaf['op']
/** テーブル OT の対象の種類 */
type Target = 'title' | 'body' | 'date' | 'text' | 'number' | 'tristate' | 'enum' | 'none'

/** テーブル OT(○ の演算子) */
const TARGET_OPS: Record<Target, readonly Op[]> = {
  title: ['eq', 'ne', 'contains', 'not_contains'], // OT1
  body: ['contains', 'not_contains'], // OT2
  date: ['gt', 'lt', 'gte', 'lte'], // OT3
  text: ['eq', 'ne', 'contains', 'not_contains'], // OT4
  number: ['eq', 'ne', 'gt', 'lt', 'gte', 'lte'], // OT5
  tristate: ['state'], // OT6
  enum: ['eq', 'ne'], // OT7
  none: [], // OT8(relation)と知らない型
}
/** 並べられる対象(§2.8 の sort_field) */
const SORTABLE: readonly Target[] = ['title', 'date', 'text', 'number']

const FIELD_TARGET: Record<string, Target> = { text: 'text', integer: 'number', rating: 'number', tristate: 'tristate', enum: 'enum' }
const fieldTarget = (type: string): Target => FIELD_TARGET[type] ?? 'none'

/** YYYY-MM-DD の実在する日か(0000〜9999 年) */
export function isDay(s: string): boolean {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return false
  return utcDay(Number(m[1]), Number(m[2]), Number(m[3])).toISOString().slice(0, 10) === s
}

/** UTC のその日の 0 時(Date.UTC は 0〜99 年を 1900 年代に読むので、年は setUTCFullYear で置く) */
function utcDay(y: number, m: number, d: number): Date {
  const date = new Date(0)
  date.setUTCFullYear(y, m - 1, d)
  return date
}

/** 日本時間のその日(+ addDays 日)の 0 時を UTC の ISO 8601 で(§2.8 の日付の値) */
export function jstDayStart(day: string, addDays = 0): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  // 0000-01-01 の 0 時(日本時間)は -000001 年の UTC になる。'-' は数字より前なので、日時の列との文字の比べは日の順のまま
  return new Date(utcDay(y, m, d + addDays).getTime() - 9 * 3600_000).toISOString()
}

/** 木の中のタグの id(検査の前に、あるものを読むため) */
export function tagIdsOf(root: ConditionGroup): number[] {
  const ids = new Set<number>()
  const walk = (n: ConditionNode) => {
    if ('children' in n) n.children.forEach(walk)
    else if ('tagId' in n) ids.add(n.tagId)
  }
  walk(root)
  return [...ids]
}

/** 葉の対象。null = 指す先が無い(CD2) */
function targetOf(field: number | 'title' | 'body' | 'created_at' | 'updated_at', ctx: ConditionContext): { target: Target; field?: ConditionField } | null {
  if (field === 'title' || field === 'body') return { target: field }
  if (field === 'created_at' || field === 'updated_at') return { target: 'date' }
  const f = ctx.fields.get(field)
  return f ? { target: fieldTarget(f.type), field: f } : null
}

function validValue(target: Target, field: ConditionField | undefined, value: string | number): boolean {
  switch (target) {
    case 'title':
    case 'body':
    case 'text':
      return typeof value === 'string'
    case 'date':
      return typeof value === 'string' && isDay(value)
    case 'number':
      return typeof value === 'number'
    case 'enum':
      return typeof value === 'number' && field !== undefined && field.optionIds.has(value)
    default:
      return false
  }
}

/** 1 つの葉の断り(テーブル CD の優先順 = 指す先 → 演算子と型 → 値。1 つの葉に 1 つ) */
function leafIssue(leaf: Leaf, path: string, ctx: ConditionContext): ConditionIssue | null {
  if ('tagId' in leaf) return ctx.tagIds.has(leaf.tagId) ? null : { path: `${path}.tagId`, reason: 'unknown_tag' }
  if (!('field' in leaf)) return null // 検索語(対象を持たない)
  const t = targetOf(leaf.field, ctx)
  if (!t) return { path: `${path}.field`, reason: 'unknown_field' }
  if (!TARGET_OPS[t.target].includes(leaf.op)) return { path: `${path}.op`, reason: 'op_not_allowed' }
  if (!('value' in leaf)) return null // state(states は形が見る)
  return validValue(t.target, t.field, leaf.value) ? null : { path: `${path}.value`, reason: 'invalid_value' }
}

/**
 * 条件木と並びの断り(テーブル CD の CD2〜CD4)。木の全部の葉を見て、当たった所を全部返す(空 = CD5 通す)。
 * base = 体の中の条件木の場所(detail の path の頭)
 */
export function conditionIssues(root: ConditionGroup, sortField: string | null | undefined, ctx: ConditionContext, base = 'condition'): ConditionIssue[] {
  const issues: ConditionIssue[] = []
  const walk = (n: ConditionNode, path: string) => {
    if ('children' in n) n.children.forEach((c, i) => walk(c, `${path}.children.${i}`))
    else {
      const issue = leafIssue(n, path, ctx)
      if (issue) issues.push(issue)
    }
  }
  walk(root, base)
  if (sortField !== null && sortField !== undefined && sortField !== 'title' && sortField !== 'created_at' && sortField !== 'updated_at') {
    const f = ctx.fields.get(Number(sortField))
    if (!f) issues.push({ path: 'sortField', reason: 'unknown_field' })
    else if (!SORTABLE.includes(fieldTarget(f.type))) issues.push({ path: 'sortField', reason: 'op_not_allowed' })
  }
  return issues
}

/** 検査に要る定義とタグを読む(moduleId = null は横断 = フィールドは空) */
export function loadContext(t: Tx, moduleId: number | null, root: ConditionGroup): ConditionContext {
  const fields = new Map<number, { type: string; optionIds: Set<number> }>()
  if (moduleId !== null) {
    for (const f of t.all(fieldsOfModule(moduleId))) fields.set(f.id, { type: f.type, optionIds: new Set() })
    for (const o of t.all(optionsOfModule(moduleId))) fields.get(o.field_id)?.optionIds.add(o.id)
  }
  const wanted = tagIdsOf(root)
  const tagIds = new Set(wanted.length === 0 ? [] : t.all(existingTagIds(wanted)).map((r) => r.id))
  return { fields, tagIds }
}

// ---- 探す(テーブル QS。検査を通した木だけを渡す) ----

export type QueryPlan = {
  /** null = 横断 */
  moduleId: number | null
  /** 横断で除く非表示の持ち主(入口が画面のときだけ = QS5)。null = 除かない */
  hiddenFor: number | null
  condition: ConditionGroup
  /** null = updated_at */
  sortField: string | null
  sortDirection: 'asc' | 'desc'
}

const valsPath = (fieldId: number) => `$."${fieldId}"`

/** 1 語が当たるレコードの id(§2 の 13。column = 含むの 1 列か、検索語のタイトル・本文・タグ) */
function termIds(t: Tx, term: string, column: 'all' | 'title' | 'body'): Set<number> {
  const rows =
    [...term].length >= TRIGRAM_MIN
      ? t.all(termMatchIds(`${column === 'all' ? '' : `${column} : `}"${term.replace(/"/g, '""')}"`))
      : t.all(termLikeIds(`%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`, column))
  return ids(rows)
}

/** 語の全部が当たる(語の間は AND) */
function allTermsIds(t: Tx, value: string, column: 'all' | 'title' | 'body'): Set<number> {
  let acc: Set<number> | null = null
  for (const term of splitTerms(value)) {
    const ids = termIds(t, term, column)
    acc = acc === null ? ids : intersect(acc, ids)
  }
  return acc ?? new Set()
}

const intersect = (a: ReadonlySet<number>, b: ReadonlySet<number>) => new Set([...a].filter((x) => b.has(x)))
/** 葉の文の結果(集める文なので行はいつも 1 つ)の id */
const idList = (rows: { ids: number[] }[]) => rows[0]?.ids ?? []
const ids = (rows: { ids: number[] }[]) => new Set(idList(rows))

/** 肯定の葉に当たるレコードの id(母集団の外を含みうる。積は呼び手が取る) */
function positiveIds(t: Tx, leaf: Leaf, moduleId: number | null): Set<number> {
  switch (leaf.op) {
    case 'tag':
    case 'not_tag':
      return ids(t.all(taggedIds(leaf.tagId)))
    case 'text':
      return allTermsIds(t, leaf.value, 'all')
    case 'state':
      return ids(
        t.all(
          fieldStateIds(
            moduleId,
            valsPath(leaf.field as number),
            leaf.states.filter((s) => s !== 'blank'),
            leaf.states.includes('blank'),
          ),
        ),
      )
    case 'contains':
    case 'not_contains': {
      if (leaf.field === 'title' || leaf.field === 'body') return allTermsIds(t, leaf.value, leaf.field)
      const terms = splitTerms(leaf.value)
      return new Set(
        t
          .all(fieldTextValues(moduleId, valsPath(leaf.field as number)))
          .filter((r) => {
            const v = normalizeText(r.v)
            return terms.every((term) => v.includes(term))
          })
          .map((r) => r.id),
      )
    }
    case 'eq':
    case 'ne':
      if (leaf.field === 'title') return ids(t.all(titleEqIds(moduleId, leaf.value as string)))
      return ids(t.all(fieldEqIds(moduleId, valsPath(leaf.field as number), leaf.value)))
    default: {
      // gt・lt・gte・lte
      if (leaf.field === 'created_at' || leaf.field === 'updated_at') {
        const day = leaf.value as string
        // gte = その日の 0 時から・lte = 次の日の 0 時より前・gt = 次の日の 0 時から・lt = その日の 0 時より前(日本時間)
        const [op, bound] =
          leaf.op === 'gte' ? (['gte', jstDayStart(day)] as const)
          : leaf.op === 'lte' ? (['lt', jstDayStart(day, 1)] as const)
          : leaf.op === 'gt' ? (['gte', jstDayStart(day, 1)] as const)
          : (['lt', jstDayStart(day)] as const)
        return ids(t.all(dateCompareIds(moduleId, leaf.field, op, bound)))
      }
      return ids(t.all(fieldCompareIds(moduleId, valsPath(leaf.field as number), leaf.op, leaf.value as number)))
    }
  }
}

const NEGATIONS: readonly Op[] = ['ne', 'not_contains', 'not_tag']

/** 条件で探す: 当たるレコードの id を並びの順で返す。否定は母集団の中の肯定の補集合(§2.8) */
export function runQuery(t: Tx, plan: QueryPlan): number[] {
  const sortField = plan.sortField ?? 'updated_at'
  const common = sortField === 'title' || sortField === 'created_at' || sortField === 'updated_at'
  const ordered = idList(
    t.all(
      populationIds({
        moduleId: plan.moduleId,
        hiddenFor: plan.hiddenFor,
        sortKey: common ? sortField : 'field',
        sortPath: common ? null : valsPath(Number(sortField)),
        direction: plan.sortDirection,
      }),
    ),
  )
  const population = new Set(ordered)
  const evaluate = (n: ConditionNode): Set<number> => {
    if ('children' in n) {
      if (n.op === 'and') {
        let acc: Set<number> = population
        for (const c of n.children) acc = intersect(acc, evaluate(c))
        return acc
      }
      const acc = new Set<number>()
      for (const c of n.children) for (const x of evaluate(c)) acc.add(x)
      return acc
    }
    const hits = positiveIds(t, n, plan.moduleId)
    return NEGATIONS.includes(n.op) ? new Set(ordered.filter((x) => !hits.has(x))) : hits
  }
  const matched = evaluate(plan.condition)
  return ordered.filter((x) => matched.has(x))
}
