// レコードの値と画面の入力・表示の変換(データモデル §2 の 6: 未記入はキーを消す = null を送る。値の検査はサーバーの 1 か所 = テーブル VL)
import { DECIMAL_DIGITS, isDecimal, isInteger, RATING_MAX, TRISTATE_VALUES } from '../../shared/field-types'
import { rowFieldsOf } from '../../shared/row-layout'
import type { Res } from '../../shared/contracts'
import { unreachable } from '../../shared/must'

type Module = Res<'GET /api/modules'>['modules'][number]
export type Field = Module['fields'][number]
export type Block = Module['blocks'][number]

/** 入力欄の値。複数を持つ型(複数の enum・relation)は id の配列、ほかは入力の文字 */
export type FieldInput = string | number[]

/** 入力が id の配列になる型(relation は 1 つを指すものも配列 = refs の形) */
export const isListInput = (f: Pick<Field, 'type' | 'config'>) => f.type === 'relation' || (f.type === 'enum' && f.config.multiple === true)

/** 数を指数を使わない字にする(入力欄・表示・条件の下書き)。整数はそのまま、小数は有効数字 15 桁まで(VL22。1e-7 → 0.0000001) */
export const numberText = (v: number) => (Number.isInteger(v) ? String(v) : v.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: DECIMAL_DIGITS }))
/** 値を字にする(数は numberText) */
export const valueText = (v: unknown) => (typeof v === 'number' ? numberText(v) : String(v))

/** 整数の入力の字を数にする。整数の形でないか、安全な整数でない(数にすると丸まる・Infinity になる)なら undefined(字のまま送り、サーバーが断る = VL4) */
export function integerOf(text: string): number | undefined {
  const t = text.trim()
  if (!/^-?\d+$/.test(t)) return undefined
  const n = Number(t)
  return isInteger(n) ? n : undefined
}

/**
 * 小数の入力の字を数にする。数の形でない・有効数字が 15 桁を超える・VL22 の範囲の外(Infinity を含む)・0 でない字が 0 になるなら
 * undefined(字のまま送り、サーバーが断る = VL23。数にして送ると Infinity が JSON で null になり、値が消える)
 */
export function decimalOf(text: string): number | undefined {
  const t = text.trim()
  if (!/^-?\d+(\.\d+)?$/.test(t)) return undefined
  const digits = t.replace(/^-/, '').replace('.', '').replace(/^0+/, '').replace(/0+$/, '')
  if (digits.length > DECIMAL_DIGITS) return undefined
  const n = Number(t)
  return isDecimal(n) && (n !== 0 || digits === '') ? n : undefined
}

export const TRISTATE_LABELS: Record<(typeof TRISTATE_VALUES)[number], string> = { yes: 'あり', no: 'なし', unknown: '不明' }

/** 保存した vals の値を入力欄の値にする(relation は vals に無いので formValues が refs から作る) */
function inputOf(f: Field, stored: unknown): FieldInput {
  if (isListInput(f)) return Array.isArray(stored) ? (stored as number[]) : []
  if (stored === undefined || stored === null) return ''
  return valueText(stored)
}

/** 入力欄の値を API の値にする(空は null = キーを消す)。整数・小数に読めない文字はそのまま送り、サーバーが断る(テーブル VL の VL4・VL23。integerOf・decimalOf) */
export function valOf(f: Pick<Field, 'type'>, input: FieldInput): unknown {
  if (Array.isArray(input)) return input
  if (input.trim() === '') return null
  switch (f.type) {
    case 'integer':
      return integerOf(input) ?? input
    case 'decimal':
      return decimalOf(input) ?? input
    case 'rating':
    case 'enum':
      return Number(input)
    case 'text':
    case 'date':
    case 'tristate':
    case 'relation': // 配列で来る(上で返す)
      return input
    default:
      return unreachable(f.type)
  }
}

type Stored = { vals: Readonly<Record<string, unknown>>; notes: Readonly<Record<string, string>>; refs: readonly { fieldId: number; recordId: number }[] }

/** フォームの中身(入力欄の値・補足)と、そのまま送り返す値(keep) */
export type FormValues = {
  inputs: Record<string, FieldInput>
  notes: Record<string, string>
  keep: { vals: Record<string, unknown>; notes: Record<string, string>; refs: Record<string, number[]> }
}

/**
 * 保存した内容を、入力欄を出すフィールド(editing = 有効なフィールド)の値と、そのまま送り返す値(keep)に分ける。
 * 廃止したフィールドは入力欄を出さないので、その値・補足・関連は keep に入る(廃止は値を消さない = データモデル §2 の 9。PUT は全部を置き換えるので、送らないと消える)
 */
export function formValues(editing: readonly Field[], stored: Stored): FormValues {
  const ids = new Set(editing.map((f) => String(f.id)))
  const refs: Record<string, number[]> = {}
  for (const r of stored.refs) (refs[String(r.fieldId)] ??= []).push(r.recordId)
  const out: FormValues = { inputs: {}, notes: {}, keep: { vals: {}, notes: {}, refs: {} } }
  for (const f of editing) out.inputs[String(f.id)] = f.type === 'relation' ? (refs[String(f.id)] ?? []) : inputOf(f, stored.vals[String(f.id)])
  for (const [k, v] of Object.entries(stored.vals)) if (!ids.has(k)) out.keep.vals[k] = v
  for (const [k, v] of Object.entries(refs)) if (!ids.has(k)) out.keep.refs[k] = v
  for (const [k, v] of Object.entries(stored.notes)) (ids.has(k) ? out.notes : out.keep.notes)[k] = v
  return out
}

/** フォームの中身から API の vals・notes・refs を作る(keep を先に置き、入力欄の値で上書きする) */
export function bodyOf(editing: readonly Field[], form: FormValues) {
  const vals: Record<string, unknown> = { ...form.keep.vals }
  const refs: Record<string, number[]> = { ...form.keep.refs }
  for (const f of editing) {
    const input = form.inputs[String(f.id)] ?? (isListInput(f) ? [] : '')
    if (f.type === 'relation') refs[String(f.id)] = Array.isArray(input) ? input : []
    else vals[String(f.id)] = valOf(f, input)
  }
  // 空の補足はサーバーがキーを消す(VL18)
  return { vals, notes: { ...form.keep.notes, ...form.notes }, refs }
}

/** 廃止した定義(選択肢・フィールド・モジュール)のラベルに「廃止」と添える(テーブル VS の VS6) */
export const archivedLabel = (d: { label: string; archived: boolean }) => (d.archived ? `${d.label}(廃止)` : d.label)
/** 消した指す先の題に「削除済み」と添える(テーブル VS の VS8) */
export const deletedTitle = (title: string) => `${title}(削除済み)`

const INTEGER_FORMAT = new Intl.NumberFormat('ja-JP')
const DECIMAL_FORMAT = new Intl.NumberFormat('ja-JP', { maximumSignificantDigits: DECIMAL_DIGITS })
/** 数を見せる字(桁区切り。小数は書いた桁のまま。単位は添えない = 呼び手が添える。見た目.md の表 RV の RV7) */
export function numberShown(f: Pick<Field, 'type'>, v: unknown): string {
  if (typeof v !== 'number') return valueText(v)
  if (f.type === 'integer') return INTEGER_FORMAT.format(v)
  if (f.type === 'decimal') return DECIMAL_FORMAT.format(v)
  return valueText(v)
}

/** 選んだ選択肢(選んだ順。廃止した選択肢は「廃止」と添える = テーブル VS の VS6。知らない id は字のまま・色なし) */
export const chosenOptions = (f: Field, v: unknown): { label: string; color: string | null }[] =>
  (Array.isArray(v) ? v : [v]).map((id) => {
    const o = f.options.find((x) => x.id === id)
    return o === undefined ? { label: String(id), color: null } : { label: archivedLabel(o), color: o.color }
  })

/** 値を表示の文字にする(relation は値に入らない。指す先の題で出す)。廃止した選択肢は「廃止」と添える(テーブル VS の VS6)。複数の選択肢は sep でつなぐ。数は単位を添える */
export function displayValue(f: Field, v: unknown, sep = '、'): string {
  switch (f.type) {
    case 'rating':
      return typeof v === 'number' ? '★'.repeat(v) + '☆'.repeat(RATING_MAX - v) : String(v)
    case 'tristate':
      return TRISTATE_LABELS[v as keyof typeof TRISTATE_LABELS] ?? String(v)
    case 'date':
      return typeof v === 'string' ? v.replaceAll('-', '/') : String(v)
    case 'integer':
    case 'decimal':
      return `${numberShown(f, v)}${f.unit ?? ''}`
    case 'enum':
      return chosenOptions(f, v)
        .map((o) => o.label)
        .join(sep)
    case 'text':
    case 'relation': // vals に入らない(呼び手が refs で出す)
      return String(v)
    default:
      return unreachable(f.type)
  }
}

/** 一覧の列(有効なフィールドで list_order のあるもの。テーブル VS の VS3) */
// relation は一覧の API が関連を返さないので列に出さない(テーブル VS の脚注)。列の決め方は行に出すフィールドの読み(shared/row-layout.ts)と 1 つ
export const listColumns = (fields: readonly Field[]) => rowFieldsOf(null, fields)

/** フィールドをブロックごとに分ける(ブロックの外 → ブロックの並び。フィールドが無いブロックは出さない = データモデル §2 の 3) */
export function blockGroups(fields: readonly Field[], blocks: readonly Block[]): { block: Block | null; fields: Field[] }[] {
  const ordered = [...fields].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
  const groups = [{ block: null as Block | null, fields: ordered.filter((f) => f.blockId === null) }]
  for (const b of [...blocks].sort((x, y) => x.sortOrder - y.sortOrder || x.id - y.id)) groups.push({ block: b, fields: ordered.filter((f) => f.blockId === b.id) })
  return groups.filter((g) => g.fields.length > 0)
}

/** タグを足す(前後の空白を除き、空と同じ名前は足さない。名前の検査はサーバー = テーブル VL の VL20・VL21) */
export const withTag = (tags: readonly string[], raw: string) => {
  const name = raw.trim()
  return name === '' || tags.includes(name) ? [...tags] : [...tags, name]
}
