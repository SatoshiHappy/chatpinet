// ユーザーとモジュールの非表示(データモデル §2 の 15・テーブル HD)。非表示はユーザーごとに行を持ち、書くときは一覧で置き換える(行を消す = §2 の 3)
import { z } from 'zod'
import { read, write } from './run'

export const allUsers = read('SELECT id, name FROM user ORDER BY id', z.strictObject({ id: z.number(), name: z.string() }))
export const userExists = read('SELECT id FROM user WHERE id = ?', z.strictObject({ id: z.number() }), (userId: number) => [userId])

export const allHidden = read('SELECT user_id AS userId, module_id AS moduleId FROM user_hidden_module ORDER BY user_id, module_id', z.strictObject({ userId: z.number(), moduleId: z.number() }))

/** 渡した id のうち、在るモジュールの id(廃止を含む = HD4) */
export const existingModuleIds = read('SELECT id FROM module WHERE id IN (SELECT value FROM json_each(?))', z.strictObject({ id: z.number() }), (moduleIds: readonly number[]) => [
  JSON.stringify(moduleIds),
])

export const clearHidden = write('DELETE FROM user_hidden_module WHERE user_id = ?', (userId: number) => [userId])
export const insertHidden = write('INSERT INTO user_hidden_module (user_id, module_id) SELECT ?, value FROM json_each(?)', (userId: number, moduleIds: readonly number[]) => [
  userId,
  JSON.stringify(moduleIds),
])
