// 画面から API を呼ぶ 1 か所(fetch を直に書かない)。鍵は契約の「メソッド + パス」。応答と体の型は契約から取る。
// 401(Access のログインが切れた)と 409 contract_mismatch(画面が古い = テーブル EN の EN5)は、読み込み直して直す
import type { Body, ContractKey, Res } from '../../shared/contracts'
import { pathOf, type Params } from '../../shared/contracts/paths'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../../shared/contract-version'
import type { ErrorBody } from '../../shared/errors'

export class ApiError extends Error {
  readonly status: number
  readonly body: ErrorBody | null
  constructor(status: number, body: ErrorBody | null) {
    super(body?.error ?? `HTTP ${status}`)
    this.status = status
    this.body = body
  }
}

type Options<K extends ContractKey> = { params?: Params<K>; query?: Record<string, string>; body?: Body<K> }

export async function api<K extends ContractKey>(key: K, opts: Options<K> = {}): Promise<Res<K>> {
  const [method] = key.split(' ') as [string]
  const path = pathOf(key, (opts.params ?? {}) as Params<K>)
  const url = opts.query ? `${path}?${new URLSearchParams(opts.query)}` : path
  const headers: Record<string, string> = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  const res = await fetch(url, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) })
  if (res.ok) return (await res.json()) as Res<K>
  const body = (await res.json().catch(() => null)) as ErrorBody | null
  if (res.status === 401 || (res.status === 409 && body?.error === 'contract_mismatch')) {
    // 読み込み直すまでの間は応答を返さない(同時に断られたほかの呼び出しも、読み込み直しを待つ)
    if (reloading || mayReload()) {
      if (!reloading) location.reload()
      reloading = true
      return new Promise<never>(() => {})
    }
  }
  throw new ApiError(res.status, body)
}

const RELOADED_AT = 'chatpinet:reloaded_at'
let reloading = false
/**
 * 続けて読み込み直さない(直らない原因 = Access の設定の誤り・古い index.html の配り続けで、読み込み直しが止まらなくなる)。1 分以内の 2 回目は誤りを出す。
 * ストレージが使えない(Safari でサイトのデータを止めている)ときは、続けて読み込み直さないことを守れないので、読み込み直さずに誤りを出す
 */
export function mayReload(storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage, now = Date.now()): boolean {
  try {
    const last = Number(storage.getItem(RELOADED_AT) ?? 0)
    if (!reloadAllowed(last, now)) return false
    storage.setItem(RELOADED_AT, String(now))
    return true
  } catch {
    return false
  }
}
export const reloadAllowed = (lastReloadAt: number, now: number) => now - lastReloadAt >= 60_000

/** 断りの理由を画面の文にする(知らないものはコードのまま) */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return '通信に失敗しました。もう一度お試しください。'
  switch (e.body?.error) {
    case 'version_conflict':
      return 'ほかの人が先に直しました。開き直してからもう一度直してください。'
    case 'unauthenticated':
      return 'ログインを確かめられませんでした。しばらくしてから開き直してください。'
    case 'contract_mismatch':
      return '画面が古いままです。しばらくしてから開き直してください。'
    case 'not_found':
      return '見つかりません(消されたかもしれません)。'
    case 'invalid_body':
    case 'invalid_value':
      return '入力の形が正しくありません。'
    default:
      return `保存できませんでした(${e.message})。`
  }
}
