// フィールドの型の表(データモデル §2 の 6・7 と テーブル VL。値の検査の 1 か所)。レコードを書く処理は全部(画面・MCP・取り込み)ここを通す。
// 型を足すときはこの表に行を足す(値の検査・条件の対象・並べられるか・一覧の短い値・AI に見せる値の形。DB は型の名前を縛らない)。画面も読むので zod を持たない(config の形の zod は shared/contracts)

export const TEXT_MAX = 10_000
export const NOTE_MAX = 2_000
export const TAG_NAME_MAX = 100
export const TAGS_MAX = 50
/** 複数選択と、複数を指す関連の個数の上限 */
export const MULTI_MAX = 100
export const RATING_MIN = 1
export const RATING_MAX = 5
export const TRISTATE_VALUES = ['yes', 'no', 'unknown'] as const
/** decimal の絶対値の上限(未満)と有効数字の桁(書いた値と読んだ値が同じになる範囲 = VL22) */
export const DECIMAL_LIMIT = 1e15
export const DECIMAL_DIGITS = 15

/** integer の値か(VL3・VL4。安全な整数) */
export const isInteger = (v: unknown): v is number => Number.isSafeInteger(v)

/** decimal の値か(VL22・VL23。条件の値も同じ = テーブル OT の OT9) */
export const isDecimal = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < DECIMAL_LIMIT && Number(v.toPrecision(DECIMAL_DIGITS)) === v

/** YYYY-MM-DD の実在する日か(0000〜9999 年。VL24・VL25 と、条件の日付の値) */
export function isDay(v: unknown): v is string {
  if (typeof v !== 'string') return false
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m !== null && utcDay(Number(m[1]), Number(m[2]), Number(m[3])).toISOString().slice(0, 10) === v
}

/** UTC のその日の 0 時(Date.UTC は 0〜99 年を 1900 年代に読むので、年は setUTCFullYear で置く) */
export function utcDay(y: number, m: number, d: number): Date {
  const date = new Date(0)
  date.setUTCFullYear(y, m - 1, d)
  return date
}

/** config の形(型ごと。shared/contracts の fieldConfig が入力を検査する) */
export type FieldConfig = { multiple?: boolean; targetModuleId?: number }

/** 値を検査するときに要る、そのフィールドの周りの事実(enum = そのフィールドの選択肢の id。廃止を含む = §2 の 9) */
export type ValueContext = { optionIds: ReadonlySet<number> }

const isIdList = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => Number.isSafeInteger(x) && (x as number) > 0) && new Set(v).size === v.length

/** 条件の対象の種類(データモデルのテーブル OT の行。フィールドの型が当たるもの) */
export type ConditionTarget = 'text' | 'number' | 'decimal' | 'day' | 'tristate' | 'enum'

type TypeSpec = {
  /** 型の画面の名前(管理の画面。AI にも型の意味として見せる) */
  label: string
  /** 値の検査(テーブル VL) */
  valid: (v: unknown, config: FieldConfig, ctx: ValueContext) => boolean
  /** 条件の対象の種類(テーブル OT。null = 条件にできない = OT8) */
  condition: ConditionTarget | null
  /** 並べられるか(§2.8 の sort_field) */
  sortable: boolean
  /** 一覧の行の 2 行目(短い値)に出すか(false = 3 行目。見た目.md の表 LV) */
  short: boolean
  /** AI(MCP)に見せる値の形 */
  ai: string
}

export const FIELD_TYPES = {
  text: { label: '文字', valid: (v) => typeof v === 'string' && v.length <= TEXT_MAX, condition: 'text', sortable: true, short: false, ai: '文字' }, // VL1・VL2・OT4
  integer: { label: '整数', valid: isInteger, condition: 'number', sortable: true, short: true, ai: '整数' }, // VL3・VL4・OT5
  rating: {
    label: `評価(${RATING_MIN}〜${RATING_MAX})`,
    valid: (v) => Number.isInteger(v) && (v as number) >= RATING_MIN && (v as number) <= RATING_MAX,
    condition: 'number',
    sortable: true,
    short: true,
    ai: `${RATING_MIN}〜${RATING_MAX} の整数`,
  }, // VL5・VL6・OT5
  decimal: { label: '小数', valid: isDecimal, condition: 'decimal', sortable: true, short: true, ai: '小数' }, // VL22・VL23・OT9
  date: { label: '日付', valid: isDay, condition: 'day', sortable: true, short: true, ai: 'YYYY-MM-DD の文字' }, // VL24・VL25・OT10
  tristate: { label: 'あり・なし・不明', valid: (v) => (TRISTATE_VALUES as readonly unknown[]).includes(v), condition: 'tristate', sortable: false, short: true, ai: TRISTATE_VALUES.map((v) => `"${v}"`).join('・') }, // VL7・VL8・OT6
  enum: {
    label: '選択(選択肢から選ぶ)',
    // VL9〜VL12。複数の空の配列は呼び手がキーを消す(isEmptyValue)
    valid: (v, config, ctx) =>
      config.multiple === true ? isIdList(v) && v.length <= MULTI_MAX && v.every((x) => ctx.optionIds.has(x)) : typeof v === 'number' && ctx.optionIds.has(v),
    condition: 'enum',
    sortable: false,
    short: true,
    ai: '選択肢のラベル(multiple は配列)',
  }, // OT7
  relation: { label: '関連(ほかのレコードを指す)', valid: () => false, condition: null, sortable: false, short: false, ai: '指す先のレコードの id(multiple は配列)' }, // VL13(値は refs で受ける)・OT8
} as const satisfies Record<string, TypeSpec>

export type FieldType = keyof typeof FIELD_TYPES
/** 型の名前の一覧(zod の enum に渡せる形。型の表の行の順) */
export const FIELD_TYPE_NAMES = Object.keys(FIELD_TYPES) as [FieldType, ...FieldType[]]

// 型の名前は DB の読み(worker/db/modules.ts)と契約が型の表の名前に絞る(データモデル §2 の 8)。下は型の表にある名前だけを受ける
/** 条件の対象の種類(null = 条件にできない = OT8) */
export const conditionTargetOf = (type: FieldType): ConditionTarget | null => FIELD_TYPES[type].condition
/** 並べられる型か */
export const isSortableType = (type: FieldType): boolean => FIELD_TYPES[type].sortable
/** 一覧の短い値に出す型か */
export const isShortType = (type: FieldType): boolean => FIELD_TYPES[type].short
/** 型の画面の名前 */
export const typeLabel = (type: FieldType): string => FIELD_TYPES[type].label
/** AI(MCP)に見せる、型ごとの意味と値の形(text = 文字(値: 文字); …。型の間は「; 」= 値の形の中の「・」と分ける) */
export const AI_TYPES = FIELD_TYPE_NAMES.map((t) => `${t} = ${FIELD_TYPES[t].label}(値: ${FIELD_TYPES[t].ai})`).join('; ')
/** AI(MCP)に見せる、型ごとの値の形(text = 文字; integer = 整数; …) */
export const AI_VALUE_FORMS = FIELD_TYPE_NAMES.map((t) => `${t} = ${FIELD_TYPES[t].ai}`).join('; ')

/**
 * 未記入として扱う値(キーを消す = §2 の 6・テーブル VL)。null はどの型でも、空白だけの文字(空の文字を含む)は text、空の配列は複数の enum。
 * 画面も同じ規則で空の入力欄を未記入にする。relation は vals に置けないので呼び手が先に断る
 */
export const isEmptyValue = (type: FieldType, config: FieldConfig, v: unknown) =>
  v === null || (type === 'text' && typeof v === 'string' && v.trim() === '') || (type === 'enum' && config.multiple === true && Array.isArray(v) && v.length === 0)

/** 値が型に合うか(テーブル VL)。未記入(isEmptyValue)は呼び手が先に除く */
export function validValue(type: FieldType, config: FieldConfig, value: unknown, ctx: ValueContext): boolean {
  return FIELD_TYPES[type].valid(value, config, ctx)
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

/**
 * 単位と短い名前を、使わない型のフィールドに書こうとしているか(テーブル DF の DF4。データモデル §2.24)。
 * 単位 = integer・decimal、短い名前 = tristate だけ。null(消す)と送らない(undefined)はどの型でもよい
 */
export const unitOrShortLabelMisplaced = (type: string, patch: { unit?: string | null; shortLabel?: string | null }) =>
  (patch.unit != null && type !== 'integer' && type !== 'decimal') || (patch.shortLabel != null && type !== 'tristate')
