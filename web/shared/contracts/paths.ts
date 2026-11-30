// 鍵からパスを作る部品(画面も読むので zod を持たない)
import type { ContractKey } from './index'

/** パスの中の値の名前(:名前) */
type ParamNames<P extends string> = P extends `${string}:${infer N}/${infer Rest}` ? N | ParamNames<`/${Rest}`> : P extends `${string}:${infer N}` ? N : never
type PathOf<K extends string> = K extends `${string} ${infer P}` ? P : never
export type Params<K extends ContractKey> = { [N in ParamNames<PathOf<K>>]: number }

/** 鍵をメソッドとパスに分ける */
export function splitKey(key: string): { method: string; path: string } {
  const [method, path] = key.split(' ') as [string, string]
  return { method, path }
}

/** 鍵とパスの値から URL のパスを作る(画面とテストが使う。手で '/api/...' を書かない) */
export function pathOf<K extends ContractKey>(key: K, params: Params<K>): string {
  const { path } = splitKey(key)
  return path.replace(/:([A-Za-z]+)/g, (_, n: string) => String((params as Record<string, number>)[n]))
}
