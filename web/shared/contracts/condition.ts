// 条件木の形(データモデル §2.8)。保存条件・条件で探す・MCP の search_records(名前を id に直した後)が同じ形を使う。
// ここは形(テーブル CD の CD1)だけを見る。指す先・演算子と型・値の検査(CD2〜CD4。演算子と型の正本 = テーブル OT)は Worker の services/condition.ts が行う。
// 保存した条件木は書き換えないので、形を変えるときは足すだけにする(新しい対象は field の union を広げず、新しい op かキーの葉で足す)
import { z } from 'zod'
import type { ConditionTarget } from '../field-types'
import { splitTerms, TERMS_MAX } from '../normalize'

export const CONDITION_DEPTH_MAX = 10
export const CONDITION_NODES_MAX = 100
export const CONDITION_TEXT_MAX = 1_000

/** 共通項目のうち条件と並びの対象にできるもの(field の文字の値) */
export const CONDITION_COMMON_ITEMS = ['title', 'body', 'created_at', 'updated_at'] as const
export const TRISTATE_STATES = ['yes', 'no', 'unknown', 'blank'] as const
/** 比べる葉の演算子 */
export const COMPARE_OPS = ['eq', 'ne', 'gt', 'lt', 'gte', 'lte'] as const
/** 共通項目のうち並べられるもの(sortField の文字の値) */
export const SORT_COMMON_ITEMS = ['title', 'created_at', 'updated_at'] as const

const id = z.number().int().positive()
/** フィールドの id(数)か共通項目の名前。数字の文字は断る(JSON の型だけで見分ける) */
const field = z.union([id, z.enum(CONDITION_COMMON_ITEMS)])
/** 文字の値。空白だけは断る(値は変えない。eq は正規化しない完全一致なので trim しない) */
const text = z
  .string()
  .max(CONDITION_TEXT_MAX)
  .refine((s) => !/^\s*$/.test(s), '空白だけの文字')
/** 含むと検索語の値(§2 の 13 の語に分けて 1〜20 語) */
const terms = text.refine((s) => splitTerms(s).length <= TERMS_MAX, `${TERMS_MAX} 語まで`)
/** 値の形の大枠(文字か有限の数)。対象の型(整数・小数・日付)に合うかは CD4 */
const value = z.union([text, z.number()])

const leaf = z.discriminatedUnion('op', [
  z.strictObject({ op: z.enum(COMPARE_OPS), field, value }),
  z.strictObject({ op: z.enum(['contains', 'not_contains']), field, value: terms }),
  z.strictObject({
    op: z.literal('state'),
    field,
    states: z
      .array(z.enum(TRISTATE_STATES))
      .min(1)
      .refine((s) => new Set(s).size === s.length, '状態が重なる'),
  }),
  z.strictObject({ op: z.enum(['tag', 'not_tag']), tagId: id }),
  z.strictObject({ op: z.literal('text'), value: terms }),
])

type Leaf = z.output<typeof leaf>
type LeafOp = Leaf['op']

/** 葉が指す対象の種類: フィールドの型の対象(型の表 FIELD_TYPES の condition)と共通項目(title・body・created_at と updated_at = date) */
export type ConditionItem = ConditionTarget | 'title' | 'body' | 'date'
/** 対象ごとに使える演算子(データモデルのテーブル OT の ○。Worker の検査が正本として使い、画面はこの一部に絞ってラベルを付ける) */
export const CONDITION_OPS = {
  title: ['eq', 'ne', 'contains', 'not_contains'], // OT1
  body: ['contains', 'not_contains'], // OT2
  date: ['gt', 'lt', 'gte', 'lte'], // OT3
  text: ['eq', 'ne', 'contains', 'not_contains'], // OT4
  number: COMPARE_OPS, // OT5
  tristate: ['state'], // OT6
  enum: ['eq', 'ne'], // OT7
  decimal: COMPARE_OPS, // OT9
  day: COMPARE_OPS, // OT10
} as const satisfies Record<ConditionItem, readonly LeafOp[]>

export type ConditionGroup = { op: 'and' | 'or'; children: ConditionNode[] }
export type ConditionNode = ConditionGroup | Leaf

const groupShape: z.ZodType<ConditionGroup, ConditionGroup> = z
  .strictObject({
    op: z.enum(['and', 'or']),
    get children(): z.ZodArray<z.ZodType<ConditionNode, ConditionNode>> {
      return z.array(node)
    },
  })
  .refine((g) => g.op === 'and' || g.children.length > 0, '空の or')
const node: z.ZodType<ConditionNode, ConditionNode> = z.union([groupShape, leaf])

/**
 * 深さ(根 = 1)と節の数が上限の中か(形を読む前の打ち切り)。zod の再帰の前に、繰り返しで数えて上限を超えたらすぐ止める
 * (深い木で stack を溢れさせない・広い木を全部読まない)。名前の条件木(MCP)も名前を id に直す前にこれを通す
 */
export function withinConditionLimits(root: unknown): boolean {
  const stack: { n: unknown; depth: number }[] = [{ n: root, depth: 1 }]
  let nodes = 0
  while (stack.length > 0) {
    const { n, depth } = stack.pop() as { n: unknown; depth: number }
    nodes += 1
    if (nodes > CONDITION_NODES_MAX || depth > CONDITION_DEPTH_MAX) return false
    const children = typeof n === 'object' && n !== null && 'children' in n ? (n as { children: unknown }).children : undefined
    if (Array.isArray(children)) {
      if (nodes + stack.length + children.length > CONDITION_NODES_MAX) return false
      for (const c of children) stack.push({ n: c, depth: depth + 1 })
    }
  }
  return true
}

/** 上限を超えた木の代わりに渡す値(どの形にも合わないので、木を読まずに形の誤り = CD1 になる) */
const OVER_LIMITS = Symbol('over_limits')

/**
 * 木の形の schema の前に、深さと節の上限の打ち切りを付ける(id の条件木と MCP の名前の条件木が使う)。
 * preprocess の入力の型は unknown なので(実行のときは何の JSON も来る)、書き出す型を木の型に戻す(画面が送る体を tsc が見る)
 */
export function limitedTree<T>(shape: z.ZodType<T, T>): z.ZodType<T, T> {
  return z.preprocess((v: unknown, ctx) => {
    if (withinConditionLimits(v)) return v
    ctx.addIssue({ code: 'custom', message: `深さ ${CONDITION_DEPTH_MAX}・節 ${CONDITION_NODES_MAX} まで` })
    return OVER_LIMITS
  }, shape) as unknown as z.ZodType<T, T>
}

/** 条件木(根はグループ。and の children が空 = 全件) */
export const condition = limitedTree(groupShape)

/** 並びの対象(共通項目か、text・integer・rating のフィールドの id の 10 進の文字。並べられるかは CD3)。refine は契約の版の hash に入らない(形の JSON Schema に出ないため) */
export const sortField = z.union([
  z.enum(SORT_COMMON_ITEMS),
  z
    .string()
    .regex(/^[1-9]\d{0,15}$/)
    .refine((v) => Number.isSafeInteger(Number(v)), '安全な整数でない'),
])
export const sortDirection = z.enum(['asc', 'desc'])
