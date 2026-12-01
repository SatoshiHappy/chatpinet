// フィールドの型の表(データモデル §2 の 6・7 と テーブル VL。値の検査の 1 か所)。レコードを書く処理は全部(画面・MCP・取り込み)ここを通す。
// 型を足すときはこの表に行を足す(DB は型の名前を縛らない)。画面も読むので zod を持たない(config の形の zod は shared/contracts)

export const TEXT_MAX = 10_000
export const NOTE_MAX = 2_000
export const TAG_NAME_MAX = 100
export const TAGS_MAX = 50
/** 複数選択と、複数を指す関連の個数の上限 */
export const MULTI_MAX = 100
export const RATING_MIN = 1
export const RATING_MAX = 5
export const TRISTATE_VALUES = ['yes', 'no', 'unknown'] as const

/** config の形(型ごと。shared/contracts の fieldConfig が入力を検査する) */
export type FieldConfig = { multiple?: boolean; targetModuleId?: number }

/** 値を検査するときに要る、そのフィールドの周りの事実(enum = そのフィールドの選択肢の id。廃止を含む = §2 の 9) */
export type ValueContext = { optionIds: ReadonlySet<number> }

const isIdList = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => Number.isSafeInteger(x) && (x as number) > 0) && new Set(v).size === v.length

type TypeSpec = {
  /** vals に値を持つか(relation は record_ref に持つ = §2 の 6) */
  inVals: boolean
  valid: (v: unknown, config: FieldConfig, ctx: ValueContext) => boolean
}

export const FIELD_TYPES = {
  text: { inVals: true, valid: (v) => typeof v === 'string' && v.length <= TEXT_MAX }, // VL1・VL2
  integer: { inVals: true, valid: (v) => Number.isSafeInteger(v) }, // VL3・VL4
  rating: { inVals: true, valid: (v) => Number.isInteger(v) && (v as number) >= RATING_MIN && (v as number) <= RATING_MAX }, // VL5・VL6
  tristate: { inVals: true, valid: (v) => (TRISTATE_VALUES as readonly unknown[]).includes(v) }, // VL7・VL8
  enum: {
    inVals: true,
    // VL9〜VL12。複数の空の配列は呼び手がキーを消す(isEmptyValue)
    valid: (v, config, ctx) =>
      config.multiple === true ? isIdList(v) && v.length <= MULTI_MAX && v.every((x) => ctx.optionIds.has(x)) : typeof v === 'number' && ctx.optionIds.has(v),
  },
  relation: { inVals: false, valid: () => false }, // VL13(値は refs で受ける)
} as const satisfies Record<string, TypeSpec>

export type FieldType = keyof typeof FIELD_TYPES
export const FIELD_TYPE_NAMES = Object.keys(FIELD_TYPES) as FieldType[]

export const isFieldType = (t: string): t is FieldType => Object.hasOwn(FIELD_TYPES, t)

/** 未記入として扱う値(キーを消す = §2 の 6)。null はどの型でも、空の配列は複数の enum だけ。relation は vals に置けないので呼び手が先に断る */
export const isEmptyValue = (type: string, config: FieldConfig, v: unknown) => v === null || (type === 'enum' && config.multiple === true && Array.isArray(v) && v.length === 0)

/** 値が型に合うか(テーブル VL)。未記入(isEmptyValue)は呼び手が先に除く */
export function validValue(type: string, config: FieldConfig, value: unknown, ctx: ValueContext): boolean {
  return isFieldType(type) && FIELD_TYPES[type].valid(value, config, ctx)
}

/** 関連の指す先の個数と形(VL14〜VL16 のうち、DB を読まずに決まる分) */
export const validRefList = (v: unknown, config: FieldConfig): v is number[] => isIdList(v) && v.length <= (config.multiple === true ? MULTI_MAX : 1)

/** 補足の値(VL18・VL19)。空の文字は呼び手がキーを消す */
export const validNote = (v: unknown): v is string => typeof v === 'string' && v.length <= NOTE_MAX

/** タグの名前を前後の空白を除いて返す。使えなければ null(VL20・VL21。§2 の 14) */
export function tagName(raw: string): string | null {
  const name = raw.trim()
  return name.length >= 1 && name.length <= TAG_NAME_MAX && !name.includes(',') ? name : null
}

/** 共通項目の名前(フィールドの name に使えない。データモデル §2 の 5。migrations の field の CHECK と同じ並び) */
export const COMMON_ITEM_NAMES = ['id', 'title', 'body', 'tags', 'created_at', 'updated_at'] as const
