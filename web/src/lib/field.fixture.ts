// 画面の単体テストのフィールド(既定 = ブロックの外・一覧の列でない・廃止していない。違う所だけ more で渡す)
import type { Field } from './vals'

export const field = (id: number, type: string, more: Partial<Field> = {}): Field => ({
  id,
  name: `f${id}`,
  label: `F${id}`,
  description: '',
  type,
  config: {},
  blockId: null,
  sortOrder: 0,
  listOrder: null,
  archived: false,
  options: [],
  ...more,
})
