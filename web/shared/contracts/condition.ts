// 条件木の形(データモデル §2.8)。保存条件・条件で探す・MCP の search_records(名前を id に直した後)が同じ形を使う。
// ここは形(テーブル CD の CD1)だけを見る。指す先・演算子と型・値の検査(CD2〜CD4 = テーブル OT)は線 2A が Worker に置く。
// 保存した条件木は書き換えないので、形を変えるときは足すだけにする(新しい対象は field の union を広げず、新しい op かキーの葉で足す)
import { z } from 'zod'

export const CONDITION_DEPTH_MAX = 10
export const CONDITION_NODES_MAX = 100
export const CONDITION_TEXT_MAX = 1_000

/** 共通項目のうち条件と並びの対象にできるもの(field の文字の値) */
export const CONDITION_COMMON_ITEMS = ['title', 'body', 'created_at', 'updated_at'] as const
export const TRISTATE_STATES = ['yes', 'no', 'unknown', 'blank'] as const

const id = z.number().int().positive()
/** フィールドの id(数)か共通項目の名前。数字の文字は断る(JSON の型だけで見分ける) */
const field = z.union([id, z.enum(CONDITION_COMMON_ITEMS)])
const text = z.string().min(1).max(CONDITION_TEXT_MAX)
/** 値の形の大枠(文字か整数)。対象の型に合うかは CD4 */
const value = z.union([text, z.number().int()])

const leaf = z.discriminatedUnion('op', [
  z.strictObject({ op: z.enum(['eq', 'ne', 'gt', 'lt', 'gte', 'lte']), field, value }),
  z.strictObject({ op: z.enum(['contains', 'not_contains']), field, value: text }),
  z.strictObject({
    op: z.literal('state'),
    field,
    states: z
      .array(z.enum(TRISTATE_STATES))
      .min(1)
      .refine((s) => new Set(s).size === s.length, '状態が重なる'),
  }),
  z.strictObject({ op: z.enum(['tag', 'not_tag']), tagId: id }),
  z.strictObject({ op: z.literal('text'), value: text }),
])

type Leaf = z.output<typeof leaf>
export type ConditionGroup = { op: 'and' | 'or'; children: ConditionNode[] }
export type ConditionNode = ConditionGroup | Leaf

const groupShape: z.ZodType<ConditionGroup> = z
  .strictObject({
    op: z.enum(['and', 'or']),
    get children(): z.ZodArray<z.ZodType<ConditionNode>> {
      return z.array(node)
    },
  })
  .refine((g) => g.op === 'and' || g.children.length > 0, '空の or')
const node: z.ZodType<ConditionNode> = z.union([groupShape, leaf])

/** 深さ(根 = 1)と節の数 */
function measure(n: ConditionNode, depth = 1): { depth: number; nodes: number } {
  if (!('children' in n)) return { depth, nodes: 1 }
  return n.children.reduce((acc, c) => {
    const m = measure(c, depth + 1)
    return { depth: Math.max(acc.depth, m.depth), nodes: acc.nodes + m.nodes }
  }, { depth, nodes: 1 })
}

/** 条件木(根はグループ。and の children が空 = 全件) */
export const condition = groupShape.refine((g) => {
  const m = measure(g)
  return m.depth <= CONDITION_DEPTH_MAX && m.nodes <= CONDITION_NODES_MAX
}, `深さ ${CONDITION_DEPTH_MAX}・節 ${CONDITION_NODES_MAX} まで`)

/** 並びの対象(共通項目か、text・integer・rating のフィールドの id の 10 進の文字。並べられるかは CD3) */
export const sortField = z.union([z.enum(['title', 'created_at', 'updated_at']), z.string().regex(/^[1-9]\d{0,15}$/)])
export const sortDirection = z.enum(['asc', 'desc'])
