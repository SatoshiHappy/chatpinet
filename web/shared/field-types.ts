// フィールドの型の表(データモデル §2 の 6・7。値の検査の 1 か所)。レコードを書く処理は全部(画面・MCP・取り込み)ここを通す。
// スライス 0 は text だけ。型を足すときはこの表に行を足す(DB は型の名前を縛らない)。画面も読むので zod を持たない

export const TEXT_MAX = 10_000

export const FIELD_TYPES = {
  text: { label: '文字', valid: (v: unknown) => typeof v === 'string' && v.length <= TEXT_MAX },
} as const satisfies Record<string, { label: string; valid: (v: unknown) => boolean }>

export type FieldType = keyof typeof FIELD_TYPES
export const FIELD_TYPE_NAMES = Object.keys(FIELD_TYPES) as FieldType[]

export const isFieldType = (t: string): t is FieldType => Object.hasOwn(FIELD_TYPES, t)

/** 値が型に合うか。未記入(null)はキーを消すので呼び手が先に除く */
export function validValue(type: string, value: unknown): boolean {
  return isFieldType(type) && FIELD_TYPES[type].valid(value)
}

/** 共通項目の名前(フィールドの name に使えない。データモデル §2 の 5。migrations の field の CHECK と同じ並び) */
export const COMMON_ITEM_NAMES = ['id', 'title', 'body', 'tags', 'created_at', 'updated_at'] as const
