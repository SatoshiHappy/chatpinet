// 並べ替え(モジュール・ブロック・フィールド・選択肢で同じ規則)。動かした後の並びを 1 から振り直す(同じ値が並んでいても直る)
import { must } from '../../../shared/must'

/** index の物を delta(-1 = 上・1 = 下)動かしたときに、sortOrder を変える物の一覧(端を越えるなら空) */
export function moved(items: readonly { id: number; sortOrder: number }[], index: number, delta: -1 | 1): { id: number; sortOrder: number }[] {
  const to = index + delta
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return []
  const next = [...items]
  const [item] = next.splice(index, 1)
  next.splice(to, 0, must(item, '範囲の中'))
  return next.flatMap((x, i) => (x.sortOrder === i + 1 ? [] : [{ id: x.id, sortOrder: i + 1 }]))
}
