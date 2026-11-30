// 要求の受け付けの判定(データモデル テーブル EN)を行ごとに通す
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { contracts } from '../shared/contracts'
import { CONTRACT_VERSION_HEADER } from '../shared/contract-version'
import { front } from '../worker/front'
import { STORE_USER_HEADER, VIA_HEADER } from '../worker/http/via'
import { accessToken, json, ORIGIN, request, serveTestCerts } from './helpers'
import { query } from './db'

beforeEach(() => serveTestCerts())

describe('EN1 JWT の検証に失敗 → 401', () => {
  const me = (token: string | undefined) => request('/api/me', { as: null, headers: token === undefined ? {} : { 'cf-access-jwt-assertion': token } })
  it('ヘッダーが無い', async () => expect((await me(undefined)).status).toBe(401))
  it('別の鍵で署名', async () => expect((await me(await accessToken({ signWith: 'other' }))).status).toBe(401))
  it('iss が違う', async () => expect((await me(await accessToken({ iss: 'https://evil.cloudflareaccess.com' }))).status).toBe(401))
  it('aud が違う', async () => expect((await me(await accessToken({ aud: 'other-app' }))).status).toBe(401))
  it('期限切れ', async () => expect((await me(await accessToken({ expiresIn: Math.floor(Date.now() / 1000) - 60 }))).status).toBe(401))
  it('RS256 でないアルゴリズムの証明(HS256)', async () => {
    const { SignJWT } = await import('jose')
    const token = await new SignJWT({ email: 'alice@example.com' })
      .setProtectedHeader({ alg: 'HS256', kid: 'test-key' })
      .setIssuer(env.ACCESS_TEAM_DOMAIN)
      .setAudience(env.ACCESS_AUD)
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('x'.repeat(32)))
    expect((await me(token)).status).toBe(401)
  })
  it('email の無い証明', async () => {
    expect((await me(await accessToken({ email: null }))).status).toBe(401)
  })
  it('形が壊れている', async () => {
    const res = await me('not-a-jwt')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthenticated' })
  })
  it('契約の全部の API と MCP が、証明の無い要求を 401 で断る(認証の外に置いた API を落とす)', async () => {
    const passed: string[] = []
    for (const key of Object.keys(contracts)) {
      const [method, path] = key.split(' ') as [string, string]
      const res = await request(path.replace(/:[a-zA-Z]+/g, '1'), { method, as: null })
      if (res.status !== 401) passed.push(`${key} → ${res.status}`)
    }
    expect(passed).toEqual([])
  })
})

describe('EN2 公開鍵を取れない → 500', () => {
  it('certs が 503', async () => {
    serveTestCerts({ fail: true })
    // 前のテストで鍵を覚えていない別のチームのドメイン(jose は取れた鍵を覚える)
    const res = await front.request(`${ORIGIN}/api/me`, { headers: { 'cf-access-jwt-assertion': await accessToken({ iss: 'https://down.example.com' }) } }, { ...env, ACCESS_TEAM_DOMAIN: 'https://down.example.com' })
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'internal' })
  })
})

describe('EN3 DO に届かない → 500', () => {
  it('stub の呼び出しが投げる', async () => {
    const broken = { getByName: () => ({ fetch: () => Promise.reject(new Error('down')) }) }
    const res = await front.request(`${ORIGIN}/api/me`, { headers: { 'cf-access-jwt-assertion': await accessToken() } }, { ...env, STORE: broken as never })
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'internal' })
  })
})

describe('EN4 CSRF が外れる → 403', () => {
  it('form の体で別のオリジン', async () => {
    const res = await request('/api/modules', { method: 'POST', headers: { origin: 'https://evil.example.com', 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=x' })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden' })
  })
  it('同じオリジンなら CSRF は通り、体が JSON でないので 400(契約の検査)', async () => {
    const res = await request('/api/modules', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=x' })
    expect(res.status).toBe(400)
  })
})

describe('EN5 契約の版が違う → 409', () => {
  it('古い画面の版', async () => {
    const res = await request('/api/me', { headers: { [CONTRACT_VERSION_HEADER]: 'old' } })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'contract_mismatch' })
  })
  it('CSRF が外れると版より先に 403(優先順)', async () => {
    const res = await request('/api/modules', { method: 'POST', headers: { [CONTRACT_VERSION_HEADER]: 'old', origin: 'https://evil.example.com', 'content-type': 'text/plain' }, body: '{}' })
    expect(res.status).toBe(403)
  })
})

describe('EN6・EN7 通す(user が無ければ作る)', () => {
  it('EN7 初めての人は行を作り、名前はメールの @ の前', async () => {
    const res = await request('/api/me', { as: 'New.Person@Example.com' })
    expect(res.status).toBe(200)
    const body = await res.json<{ id: number; email: string; name: string }>()
    expect(body.email).toBe('new.person@example.com')
    expect(body.name).toBe('new.person')
  })
  it('EN6 2 回目は同じ行', async () => {
    const a = await (await request('/api/me', { as: 'bob@example.com' })).json<{ id: number }>()
    const b = await (await request('/api/me', { as: 'bob@example.com' })).json<{ id: number }>()
    expect(b.id).toBe(a.id)
  })
  it('版のヘッダーが無い要求(MCP)も通す', async () => {
    const res = await front.request(`${ORIGIN}/api/me`, { headers: { 'cf-access-jwt-assertion': await accessToken() } }, env)
    expect(res.status).toBe(200)
  })
  it('要求が付けた人のヘッダーは効かない(Worker が JWT のメールで上書きする)', async () => {
    const res = await request('/api/me', { as: 'alice@example.com', headers: { [STORE_USER_HEADER]: 'mallory@example.com' } })
    expect((await res.json<{ email: string }>()).email).toBe('alice@example.com')
  })
  it('要求が付けた入口のヘッダー(mcp)は効かない(Worker が消し、履歴の via は screen)', async () => {
    const r = await request('/api/modules', json('POST', { name: 'via_check', label: 'v' }))
    const moduleId = (await r.json<{ id: number }>()).id
    const res = await request(`/api/modules/${moduleId}/records`, { ...json('POST', { title: 't', vals: {} }), headers: { 'content-type': 'application/json', [VIA_HEADER]: 'mcp' } })
    expect(res.status).toBe(201)
    const { id } = await res.json<{ id: number }>()
    expect(await query('SELECT via FROM record_revision WHERE record_id = ?', id)).toEqual([{ via: 'screen' }])
  })
})
