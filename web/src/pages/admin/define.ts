// 管理の画面の書き込み(テーブル DF)。書いた後は定義の読みを読み直す(断られても、並べ替えの途中まで書けた分を出すため読み直す)
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useState } from 'react'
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

/**
 * since(送った時刻)より後に読み直せた定義。読み直しに失敗していたら undefined(キャッシュは前の定義のまま)。
 * useDefine が読み直しを待ってから呼び手の onSuccess を呼ぶので、そこで呼ぶ
 */
export function freshModules(client: QueryClient, since: number) {
  const state = client.getQueryState<Res<'GET /api/modules'>>(['GET /api/modules'])
  return state !== undefined && state.dataUpdatedAt >= since ? state.data?.modules : undefined
}

/**
 * 直すフォームの作り直し(保存の後は、読み直した今の定義でフォームを作り直す = 開いている間にほかの所で変えた値も出す)。
 * n をフォームの key に入れる。別の対象へ移ったら 0 から
 */
export function useSaves(id: number) {
  const [s, setS] = useState({ id, n: 0 })
  const n = s.id === id ? s.n : 0
  return { n, saved: () => setS({ id, n: n + 1 }) }
}

/** 直すフォームの保存の知らせ(saved = 保存しました・unchanged = 変えていないので送らなかった) */
export type Note = 'saved' | 'unchanged' | null
export const noteText = (note: Note) => (note === 'saved' ? '保存しました。' : note === 'unchanged' ? '変更はありません。' : '')

/** invalid_body の断りに足す、フォームごとの理由 */
export const NAME_HINT = '名前は英小文字で始め、英小文字・数字・_ だけにしてください。'
export const RESERVED_NAMES_HINT = `フィールドの名前に ${COMMON_ITEM_NAMES.join('・')} は使えません。`
export const OPTIONS_HINT = `選択肢は ${MULTI_MAX} 個までです。`

export function defineErrorText(e: unknown, hint = ''): string {
  if (e instanceof ApiError && e.body?.error === 'duplicate_name') return '同じ名前がもうあります(廃止したものを含みます。廃止したものは廃止をやめて使ってください)。'
  if (e instanceof ApiError && e.body?.error === 'invalid_body')
    return `入力を受け付けられませんでした。空白だけの入力はできません。${hint}`
  return errorText(e)
}
