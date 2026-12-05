// 管理の画面の書き込み(テーブル DF)。書いた後は定義の読みを読み直す(断られても、並べ替えの途中まで書けた分を出すため読み直す)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError, errorText } from '../../lib/api'
import { COMMON_ITEM_NAMES, isFieldType, MULTI_MAX, type FieldType } from '../../../shared/field-types'
import type { Res } from '../../../shared/contracts'
import { changed } from './changed'
import { moved } from './order'

export type ModuleDef = Res<'GET /api/modules'>['modules'][number]
export type FieldDef = ModuleDef['fields'][number]

/** 型の画面の名前 */
export const TYPE_LABELS: Record<FieldType, string> = {
  text: '文字',
  integer: '整数',
  rating: '評価(1〜5)',
  decimal: '小数',
  date: '日付',
  tristate: 'あり・なし・不明',
  enum: '選択(選択肢から選ぶ)',
  relation: '関連(ほかのレコードを指す)',
}
export const typeLabel = (type: string) => (isFieldType(type) ? TYPE_LABELS[type] : type)

/** run = API を呼ぶ関数。成功の後は定義の読み直しを待ってから、呼び手の onSuccess が走る(移った先の画面が古い定義を出さない) */
export function useDefine<T = unknown>() {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: ['GET /api/modules'] })
  return useMutation({ mutationFn: (run: () => Promise<T>) => run(), onSuccess: refresh, onError: refresh })
}

/**
 * 直すフォームの流れ(Django Admin と同じ): 変えたキーだけを送り(開いている間にほかの所で変えた値を古い値で戻さない)、
 * 保存したら back へ戻る(次に開くと今の定義から作る)。変えていなければ送らずに戻る。
 * 保存の間(save.isPending)は呼び手が入力を止める(打った値を失わない)
 */
export function useEditForm<T extends Record<string, unknown>>(opened: T, send: (body: Partial<T>) => Promise<unknown>, back: string) {
  const save = useDefine()
  const navigate = useNavigate()
  const [base] = useState(opened)
  const submit = (now: T) => {
    const body = changed(base, now)
    if (Object.keys(body).length === 0) return void navigate(back)
    save.mutate(() => send(body), { onSuccess: () => void navigate(back) })
  }
  return { save, submit }
}

/** 並べ替え(モジュール・ブロック・フィールド・選択肢で同じ)。patch = 1 件の sortOrder を書く。move = index の物を上(-1)か下(1)へ */
export function useReorder(patch: (id: number, sortOrder: number) => Promise<unknown>) {
  const reorder = useDefine()
  const move = (items: readonly { id: number; sortOrder: number }[], index: number, delta: -1 | 1) =>
    reorder.mutate(() => Promise.all(moved(items, index, delta).map((c) => patch(c.id, c.sortOrder))))
  return { reorder, move }
}

/** invalid_body の断りに足す、フォームごとの理由 */
export const NAME_HINT = '名前は英小文字で始め、英小文字・数字・_ だけにしてください。'
export const RESERVED_NAMES_HINT = `フィールドの名前に ${COMMON_ITEM_NAMES.join('・')} は使えません。`
export const OPTIONS_HINT = `選択肢は ${MULTI_MAX} 個までです。`

export function defineErrorText(e: unknown, hint = ''): string {
  if (e instanceof ApiError && e.body?.error === 'duplicate_name') return '同じ名前がもうあります(廃止したものを含みます。廃止したものは廃止をやめて使ってください)。'
  if (e instanceof ApiError && e.body?.error === 'invalid_body') return `入力を受け付けられませんでした。空白だけの入力はできません。${hint}`
  return errorText(e)
}
