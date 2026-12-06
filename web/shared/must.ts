// 型で表せない不変条件(起きないこと)を確かめて値を返す。`!` の代わりに使う(web/CLAUDE.md の「型で表せない不変条件」)。
// 破れたら黙って undefined を流さずに投げる(理由の文はログに出る)
export function must<T>(value: T | null | undefined, reason: string): T {
  if (value === null || value === undefined) throw new Error(`invariant: ${reason}`)
  return value
}

/** switch で全部の型を並べた後の default(型の検査が網羅を守る。実行時に来たら黙って進めずに投げる = データモデル §2 の 7) */
export function unreachable(value: never): never {
  throw new Error(`invariant: 来ないはずの値 ${String(value)}`)
}
