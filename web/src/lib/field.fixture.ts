// 画面の単体テストのフィールドとモジュール(既定 = ブロックの外・一覧の列でない・廃止していない。違う所だけ more で渡す)
import type { FieldType } from '../../shared/field-types'
import type { Module } from './filter'
import type { Field } from './vals'

export const field = (id: number, type: FieldType, more: Partial<Field> = {}): Field => ({
  id,
  name: `f${id}`,
  label: `F${id}`,
  description: '',
  type,
  config: {},
  blockId: null,
  sortOrder: 0,
  listOrder: null,
  unit: null,
  shortLabel: null,
  archived: false,
  options: [],
  ...more,
})

/** 画面の単体テストのモジュール(既定 = 有効・ブロック無し・マーク無し。違う所だけ more で渡す) */
export const module = (id: number, fields: Field[] = [], more: Partial<Module> = {}): Module => ({
  id,
  name: `m${id}`,
  label: `M${id}`,
  description: '',
  category: '',
  icon: null,
  color: null,
  rowLayout: null,
  sortOrder: id,
  archived: false,
  blocks: [],
  fields,
  ...more,
})
