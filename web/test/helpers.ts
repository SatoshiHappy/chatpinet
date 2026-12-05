// テストの部品。ログインの証明は本番と同じ検証を通す(検証を外す切り替えは作らない)。公開鍵は「チームのドメイン + /cdn-cgi/access/certs」への fetch を差し替えて返す
import { env } from 'cloudflare:workers'
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose'
import { vi } from 'vitest'
import { z } from 'zod'
import { contracts, type ContractKey } from '../shared/contracts'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'
import { front } from '../worker/front'

const KID = 'test-key'
const keys = await generateKeyPair('RS256')
const otherKeys = await generateKeyPair('RS256')
const publicJwk = { ...(await exportJWK(keys.publicKey)), kid: KID, alg: 'RS256', use: 'sig' }

/** 行の無い取り込みファイル(新しく始める DO に置く) */
export const blankImport = {
  head: { format: 1, migrations: [], sqliteSequence: [], source: 'blank', codeVersion: 'test', exportedAt: '2026-11-30T00:00:00.000Z', fingerprint: '' },
  schema: [],
  tables: [],
}

/** 差し替える前の fetch(読み込んだ時に取る) */
const realFetch = globalThis.fetch

/** 公開鍵の取得を差し替える。fail = 取れない(テーブル EN の EN2) */
export function serveTestCerts(opts: { fail?: boolean } = {}) {
  const certsUrl = `${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (opts.fail && url.endsWith('/cdn-cgi/access/certs')) return new Response('down', { status: 503 })
    if (url === certsUrl) return Response.json({ keys: [publicJwk] })
    return realFetch(input, init)
  })
}

type TokenOptions = { email?: string | null; iss?: string; aud?: string; expiresIn?: string | number; signWith?: 'test' | 'other' }

export async function accessToken(opts: TokenOptions = {}) {
  const key: CryptoKey = opts.signWith === 'other' ? otherKeys.privateKey : keys.privateKey
  return new SignJWT(opts.email === null ? {} : { email: opts.email ?? 'alice@example.com' })
    .setProtectedHeader({ alg: 'RS256', kid: KID })
    .setIssuer(opts.iss ?? env.ACCESS_TEAM_DOMAIN)
    .setAudience(opts.aud ?? env.ACCESS_AUD)
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? '1h')
    .sign(key)
}

export const ORIGIN = 'http://chatpinet.test'

const contractPatterns = (Object.keys(contracts) as ContractKey[]).map((key) => {
  const [method, path] = key.split(' ') as [string, string]
  return { key, method, re: new RegExp(`^${path.replace(/:[a-zA-Z]+/g, '[^/]+')}$`) }
})

/** このテストの走りで成功の応答を受けた契約の鍵(contracts.test.ts が全部の鍵を通したかを数える) */
export const calledContracts = new Set<ContractKey>()

/** 成功の応答を契約に通す。外れたら投げる */
async function checkContract(key: ContractKey, res: Response) {
  const spec = contracts[key].response
  if (spec.kind === 'json') {
    if (res.status !== spec.status) throw new Error(`契約に外れた応答: ${key} は ${spec.status} のはずが ${res.status}`)
    const parsed = spec.schema.safeParse(await res.clone().json())
    if (!parsed.success) throw new Error(`契約に外れた応答: ${key}\n${z.prettifyError(parsed.error)}`)
  }
  calledContracts.add(key)
}

/**
 * Worker の受け付けから今の DO に届く要求(本番と同じ道)。ブラウザと同じく Origin と契約の版を付ける(テストで上書きできる)。
 * as = ログインする人のメール(null = 証明を付けない)。version = 契約の版のヘッダー(null = 付けない = MCP)。成功の応答(2xx)は、契約の対応表の schema に通す
 */
export async function request(path: string, init: RequestInit & { as?: string | null; version?: string | null } = {}) {
  const { as = 'alice@example.com', version = CONTRACT_VERSION, ...rest } = init
  const headers = new Headers(rest.headers)
  if (!headers.has('origin')) headers.set('origin', ORIGIN)
  if (version !== null && !headers.has(CONTRACT_VERSION_HEADER)) headers.set(CONTRACT_VERSION_HEADER, version)
  if (as !== null && !headers.has('cf-access-jwt-assertion')) headers.set('cf-access-jwt-assertion', await accessToken({ email: as }))
  const res = await front.request(`${ORIGIN}${path}`, { ...rest, headers }, env)
  const method = (rest.method ?? 'GET').toUpperCase()
  const pathname = path.split('?')[0] ?? path
  const key = contractPatterns.find((p) => p.method === method && p.re.test(pathname))?.key
  if (key && res.ok) await checkContract(key, res)
  return res
}

/** JSON の体で送る */
export const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

/** モジュールと text のフィールドを足す(API で)。ids を返す */
export async function addModule(name: string, fieldNames: string[] = []) {
  const res = await request('/api/modules', json('POST', { name, label: name }))
  if (res.status !== 201) throw new Error(`addModule: ${res.status} ${await res.text()}`)
  const moduleId = (await res.json<{ id: number }>()).id
  const fieldIds: Record<string, number> = {}
  for (const f of fieldNames) {
    const r = await request(`/api/modules/${moduleId}/fields`, json('POST', { name: f, label: f, type: 'text' }))
    if (r.status !== 201) throw new Error(`addField: ${r.status}`)
    fieldIds[f] = (await r.json<{ id: number }>()).id
  }
  return { moduleId, fieldIds }
}

/** フィールドを 1 つ足す(API で。型と config と選択肢を渡せる)。id を返す */
export async function addField(moduleId: number, field: Record<string, unknown>) {
  const r = await request(`/api/modules/${moduleId}/fields`, json('POST', { label: String(field.name), ...field }))
  if (r.status !== 201) throw new Error(`addField: ${r.status} ${await r.text()}`)
  return (await r.json<{ id: number }>()).id
}

/** モジュールの定義を読む(選択肢の id・モジュールのマークを引くのに使う) */
export async function moduleDef(moduleId: number) {
  const res = await request('/api/modules')
  const { modules } = await res.json<{ modules: { id: number; icon: string | null; color: string | null; fields: { id: number; options: { id: number; label: string }[] }[] }[] }>()
  const m = modules.find((x) => x.id === moduleId)
  if (!m) throw new Error('moduleDef: 無い')
  return m
}

/** 2 人目のユーザー(テストの証明のメール) */
export const BOB = 'bob@example.com'
/** ログインしたユーザーの id(as = 証明のメール。省けば alice) */
export const meOf = async (as?: string) => (await (await request('/api/me', as ? { as } : {})).json<{ id: number }>()).id
/** ユーザーごとのモジュールの一覧(GET /api/users の hiddenModuleIds・tabModuleIds) */
export async function userModuleIds(userId: number, key: 'hiddenModuleIds' | 'tabModuleIds') {
  const { users } = await (await request('/api/users')).json<{ users: ({ id: number } & Record<typeof key, number[]>)[] }>()
  return users.find((u) => u.id === userId)?.[key]
}

/** レコードを消す(API で。今の version を読んで渡す = テーブル DL の DL4)。消した後の version を返す */
export async function deleteRecord(recordId: number) {
  const { version } = await (await request(`/api/records/${recordId}`)).json<{ version: number }>()
  const res = await request(`/api/records/${recordId}`, json('DELETE', { baseVersion: version }))
  if (res.status !== 200) throw new Error(`deleteRecord: ${res.status} ${await res.text()}`)
  return (await res.json<{ version: number }>()).version
}
