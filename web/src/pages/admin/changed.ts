// 直すフォームが送る体: 開いた時(か前に保存した時)から変えたキーだけ。定義はバージョンを持たないので、
// 全部のキーを送ると、開いている間にほかの所(AI・別のタブ)で変えたキーを黙って古い値に戻すため(直すは省いたキーを変えない = テーブル DF)
export function changed<T extends Record<string, unknown>>(base: T, now: T): Partial<T> {
  const out: Partial<T> = {}
  for (const k of Object.keys(now) as (keyof T)[]) if (!Object.is(base[k], now[k])) out[k] = now[k]
  return out
}
