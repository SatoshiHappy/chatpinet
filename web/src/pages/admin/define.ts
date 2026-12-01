// 管理の画面の書き込み(テーブル DF)。書いた後は定義の読みを読み直す(断られても、並べ替えの途中まで書けた分を出すため読み直す)
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError, errorText } from '../../lib/api'
import { COMMON_ITEM_NAMES, MULTI_MAX, type FIELD_TYPES } from '../../../shared/field-types'
import type { Res } from '../../../shared/contracts'

export type ModuleDef = Res<'GET /api/modules'>['modules'][number]
export type FieldDef = ModuleDef['fields'][number]
export type FieldType = keyof typeof FIELD_TYPES

/** 型の画面の名前(並びは選ぶ欄の並び) */
export const TYPE_LABELS: Record<FieldType, string> = {
  text: '文字',
  integer: '整数',
  rating: '評価(1〜5)',
  tristate: 'はい・いいえ・不明',
  enum: '選択肢',
  relation: '関連(ほかのレコードを指す)',
}
export const typeLabel = (type: string) => (TYPE_LABELS as Record<string, string>)[type] ?? type

/** run = API を呼ぶ関数。成功の後は定義の読み直しを待ってから、呼び手の onSuccess が走る(移った先の画面が古い定義を出さない) */
export function useDefine<T = unknown>() {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: ['GET /api/modules'] })
  return useMutation({ mutationFn: (run: () => Promise<T>) => run(), onSuccess: refresh, onError: refresh })
}

/** 保存の後に読み直した定義(useDefine が読み直しを待ってから呼び手の onSuccess を呼ぶので、そこで読めば新しい) */
export const cachedModules = (client: QueryClient) => client.getQueryData<Res<'GET /api/modules'>>(['GET /api/modules'])?.modules ?? []

/** invalid_body の断りに足す、フォームごとの理由(フィールドの名前・選択肢の数) */
export const RESERVED_NAMES_HINT = `フィールドの名前に ${COMMON_ITEM_NAMES.join('・')} は使えません。`
export const OPTIONS_HINT = `選択肢は ${MULTI_MAX} 個までです。`

export function defineErrorText(e: unknown, hint = ''): string {
  if (e instanceof ApiError && e.body?.error === 'duplicate_name') return '同じ名前がもうあります(廃止したものを含みます。廃止したものは廃止をやめて使ってください)。'
  if (e instanceof ApiError && e.body?.error === 'invalid_body')
    return `入力を受け付けられませんでした。名前の形(英小文字で始め、英小文字・数字・_ だけ)と、表示名が空白だけでないかを確かめてください。${hint}`
  return errorText(e)
}
