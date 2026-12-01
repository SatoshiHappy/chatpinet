// 入力欄の値から API の vals を作る(データモデル §2 の 6: 未記入はキーを消す = null を送る)
export function valsFromInputs(fieldIds: readonly number[], inputs: Readonly<Record<string, string>>): Record<string, string | null> {
  const vals: Record<string, string | null> = {}
  for (const id of fieldIds) {
    const v = inputs[String(id)] ?? ''
    vals[String(id)] = v.trim() === '' ? null : v
  }
  return vals
}

/**
 * 保存した vals を、このフォームの入力欄の値(inputs)と、そのまま送り返す値(keep)に分ける。分けるのはフィールドの型で
 * (値の JS の型で分けると、文字列の tristate がどちらにも入らず、全部を置き換える PUT で消える)。
 * editable = 入力欄を持つ型。廃止したフィールドは入力欄を出さないので keep に入る(廃止は値を消さない = データモデル §2 の 9)
 */
export function splitVals(
  fields: readonly { id: number; type: string; archived: boolean }[],
  vals: Readonly<Record<string, unknown>>,
  editable: (type: string) => boolean,
): { inputs: Record<string, string>; keep: Record<string, unknown> } {
  const editing = new Set(fields.filter((f) => !f.archived && editable(f.type)).map((f) => String(f.id)))
  const inputs: Record<string, string> = {}
  const keep: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(vals)) {
    if (editing.has(k) && typeof v === 'string') inputs[k] = v
    else keep[k] = v
  }
  return { inputs, keep }
}
