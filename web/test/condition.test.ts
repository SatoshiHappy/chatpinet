// 条件木の契約の形(データモデル §2.8 の上限・空白・語の数)と検索語の語の分け方(§2 の 13)の単体テスト。
// テーブル CD の CD1 の行は、線 2A が API を通して test/query.test.ts で通す(ここは形の部品だけを見る)
import { describe, expect, expectTypeOf, it } from 'vitest'
import type { z } from 'zod'
import { condition, CONDITION_DEPTH_MAX, CONDITION_NODES_MAX, type ConditionGroup } from '../shared/contracts/condition'
import { splitTerms, TERMS_MAX } from '../shared/normalize'

/** 根から深さ depth の and の鎖(根 = 1。いちばん下は検索語の葉) */
function chain(depth: number): unknown {
  let n: unknown = { op: 'text', value: '露天' }
  for (let i = 1; i < depth; i++) n = { op: 'and', children: [n] }
  return n
}
/** 根の and の下に葉を並べた木(節の数 = 葉の数 + 1) */
const wide = (leaves: number) => ({ op: 'and', children: Array.from({ length: leaves }, (_, i) => ({ op: 'tag', tagId: i + 1 })) })
const ok = (v: unknown) => condition.safeParse(v).success
const one = (leaf: unknown) => ({ op: 'and', children: [leaf] })

describe('条件木の形', () => {
  it('深さは 10 まで(11 は断る)', () => {
    expect(ok(chain(CONDITION_DEPTH_MAX))).toBe(true)
    expect(ok(chain(CONDITION_DEPTH_MAX + 1))).toBe(false)
  })
  it('深さ 20,000 でも投げずに断る(zod の再帰の前に打ち切る)。誤りの文は上限', () => {
    expect(() => condition.safeParse(chain(20_000))).not.toThrow()
    const r = condition.safeParse(chain(20_000))
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.message)).toContain(`深さ ${CONDITION_DEPTH_MAX}・節 ${CONDITION_NODES_MAX} まで`)
  })
  it('節は 100 まで(101 は断る)', () => {
    expect(ok(wide(CONDITION_NODES_MAX - 1))).toBe(true)
    expect(ok(wide(CONDITION_NODES_MAX))).toBe(false)
  })
  it('空白だけの文字の値は断る(全角の空白も)。前後の空白は値を変えずに通す', () => {
    expect(ok(one({ op: 'text', value: ' 　 ' }))).toBe(false)
    expect(ok(one({ op: 'eq', field: 'title', value: '  ' }))).toBe(false)
    const r = condition.safeParse(one({ op: 'eq', field: 'title', value: '東京 ' }))
    expect(r.success && r.data.children[0]).toEqual({ op: 'eq', field: 'title', value: '東京 ' })
  })
  it('含むと検索語は 20 語まで(21 語は断る)', () => {
    const words = (n: number) => Array.from({ length: n }, (_, i) => `語${i}`).join(' ')
    expect(ok(one({ op: 'contains', field: 'body', value: words(TERMS_MAX) }))).toBe(true)
    expect(ok(one({ op: 'contains', field: 'body', value: words(TERMS_MAX + 1) }))).toBe(false)
    expect(ok(one({ op: 'text', value: words(TERMS_MAX + 1) }))).toBe(false)
  })
  it('数の値は有限の数なら形を通す(整数か小数かは対象で決まる = CD4。§2.8)', () => {
    for (const value of [Number.MAX_SAFE_INTEGER, 2 ** 53, 1.5]) expect(ok(one({ op: 'eq', field: 1, value })), String(value)).toBe(true)
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY]) expect(ok(one({ op: 'eq', field: 1, value })), String(value)).toBe(false)
  })
  it('入力の型は ConditionGroup(画面が送る体を tsc が見る)', () => {
    expectTypeOf<z.input<typeof condition>>().toEqualTypeOf<ConditionGroup>()
  })
  it('field の数字の文字は断る', () => {
    expect(ok(one({ op: 'eq', field: '1', value: 'x' }))).toBe(false)
  })
})

describe('検索語の語の分け方', () => {
  it('正規化(NFKC・かな・小文字)の後に空白(全角を含む)で分ける', () => {
    expect(splitTerms(' ＡＢＣ　サウナ  露天 ')).toEqual(['abc', 'さうな', '露天'])
    expect(splitTerms(' 　 ')).toEqual([])
  })
})
