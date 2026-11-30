// 入力欄の値から API の vals を作る(データモデル §2 の 6: 未記入はキーを消す = null を送る)
export function valsFromInputs(fieldIds: readonly number[], inputs: Readonly<Record<string, string>>): Record<string, string | null> {
  const vals: Record<string, string | null> = {}
  for (const id of fieldIds) {
    const v = inputs[String(id)] ?? ''
    vals[String(id)] = v.trim() === '' ? null : v
  }
  return vals
}
