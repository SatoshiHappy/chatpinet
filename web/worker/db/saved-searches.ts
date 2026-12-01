// 保存条件(テーブル SS。データモデル §2.12)
import { z } from 'zod'
import { read, write } from './run'

const row = z.strictObject({
  id: z.number(),
  user_id: z.number(),
  name: z.string(),
  module_id: z.number().nullable(),
  /** 条件木の JSON の文字列(この API と取り込みだけが書く = §2.12) */
  condition: z.string(),
  sort_field: z.string().nullable(),
  sort_direction: z.enum(['asc', 'desc']),
  show_on_home: z.number(),
  home_count: z.number(),
  sort_order: z.number(),
})
export type SavedSearchRow = z.output<typeof row>
const COLS = 'id, user_id, name, module_id, condition, sort_field, sort_direction, show_on_home, home_count, sort_order'

export const savedSearchesOfUser = read(`SELECT ${COLS} FROM saved_search WHERE user_id = ? ORDER BY sort_order, id`, row, (userId: number) => [userId])
export const savedSearchById = read(`SELECT ${COLS} FROM saved_search WHERE id = ?`, row, (id: number) => [id])
export const savedSearchByName = read('SELECT id FROM saved_search WHERE user_id = ? AND name = ?', z.strictObject({ id: z.number() }), (userId: number, name: string) => [
  userId,
  name,
])

/** 書く値(sortOrder = null は、そのユーザーの今の最大 + 1 = 末尾) */
type Values = {
  name: string
  moduleId: number | null
  condition: string
  /** null = updated_at(取り込みの行が持ちうる) */
  sortField: string | null
  sortDirection: 'asc' | 'desc'
  showOnHome: boolean
  homeCount: number
}

export const insertSavedSearch = write(
  `INSERT INTO saved_search (user_id, name, module_id, condition, sort_field, sort_direction, show_on_home, home_count, sort_order, created_at, updated_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, COALESCE(?9, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM saved_search WHERE user_id = ?1)), ?10, ?10)`,
  (userId: number, v: Values & { sortOrder: number | null }, now: string) => [
    userId,
    v.name,
    v.moduleId,
    v.condition,
    v.sortField,
    v.sortDirection,
    v.showOnHome ? 1 : 0,
    v.homeCount,
    v.sortOrder,
    now,
  ],
)
/** 直す(呼び手が今の行に体を重ねた全部の列を書く) */
export const updateSavedSearch = write(
  'UPDATE saved_search SET name = ?, module_id = ?, condition = ?, sort_field = ?, sort_direction = ?, show_on_home = ?, home_count = ?, sort_order = ?, updated_at = ? WHERE id = ?',
  (id: number, v: Values & { sortOrder: number }, now: string) => [
    v.name,
    v.moduleId,
    v.condition,
    v.sortField,
    v.sortDirection,
    v.showOnHome ? 1 : 0,
    v.homeCount,
    v.sortOrder,
    now,
    id,
  ],
)
export const deleteSavedSearch = write('DELETE FROM saved_search WHERE id = ?', (id: number) => [id])
