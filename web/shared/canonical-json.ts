// キーの順をそろえた JSON(同じ体か = テーブル BK の BK2・BU2、同じ内容か = RW8 を、キーの順に依らず比べる)

/** オブジェクトのキーを並べ、undefined の値を除いた JSON の文字 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}
