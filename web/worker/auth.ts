// 要求の受け付けの判定の部品。正本: docs/設計/データモデル.md テーブル EN(Worker の側 = worker/front.ts が JWT の検証を使う。DO の側 = storeEntry)
import type { Context, MiddlewareHandler } from 'hono'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'
import { nowIso } from '../shared/dates'
import { must } from '../shared/must'
import { transactOk, type StoreDb } from './db/run'
import { insertUser, userByEmail } from './db/users'
import { errorResponse } from './http/define'
import { STORE_USER_HEADER, VIA_HEADER } from './http/via'
import type { AppEnv } from './types'

const jwksByTeamDomain = new Map<string, JWTVerifyGetKey>()

/** 証明の側の誤り(jose の code)。これ以外の失敗(公開鍵を取れない等)は 401 にしない */
const TOKEN_ERRORS = new Set<string>([
  'ERR_JWS_INVALID',
  'ERR_JWT_INVALID',
  'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
  'ERR_JWT_CLAIM_VALIDATION_FAILED',
  'ERR_JWT_EXPIRED',
  'ERR_JWKS_NO_MATCHING_KEY',
  'ERR_JWKS_MULTIPLE_MATCHING_KEYS',
  'ERR_JOSE_ALG_NOT_ALLOWED',
  'ERR_JOSE_NOT_SUPPORTED',
])

function jwksFor(teamDomain: string): JWTVerifyGetKey {
  let jwks = jwksByTeamDomain.get(teamDomain)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`))
    jwksByTeamDomain.set(teamDomain, jwks)
  }
  return jwks
}

export async function verifiedEmail(token: string | undefined, teamDomain: string, aud: string) {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, jwksFor(teamDomain), {
      issuer: teamDomain,
      audience: aud,
      // Access の証明は RS256。ほかのアルゴリズムを受けない
      algorithms: ['RS256'],
    })
    return typeof payload.email === 'string' ? payload.email.toLowerCase() : null
  } catch (e) {
    // 証明そのものの誤り(形・署名・アルゴリズム・iss・aud・期限・合う鍵が無い)は 401(EN1)。理由は応答に出さない
    if (e instanceof errors.JOSEError && TOKEN_ERRORS.has(e.code)) return null
    // 公開鍵を取れない(時間切れ・5xx・壊れた応答・通信の失敗)はサーバーの障害なので 500 にする(EN2。ログインし直しても直らない)
    throw e
  }
}

const csrfCheck = csrf()

/** 新しい人の名前(メールの @ の前) */
const nameOf = (email: string) => email.split('@')[0] || email

/** EN4: Hono の csrf(体が form の形の状態を変える要求の Origin を見る)を通るか。外れると csrf は HTTPException の 403 を投げる */
async function passesCsrf(c: Context<AppEnv>): Promise<boolean> {
  let passed = false
  try {
    await csrfCheck(c, async () => {
      passed = true
    })
  } catch (e) {
    if (e instanceof HTTPException && e.status === 403) return false
    throw e
  }
  return passed
}

/**
 * DO の受け付け(テーブル EN の EN4〜EN7 の DO の側): CSRF → 契約の版 → ヘッダーのメールで user を引き、無ければ行を作る
 * (JWT の検証は Worker が先に済ませ、メールを必ず上書きして渡す)
 */
export const storeEntry =
  (db: StoreDb): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    if (!(await passesCsrf(c))) return errorResponse(c, 'forbidden') // EN4
    const version = c.req.header(CONTRACT_VERSION_HEADER)
    if (version !== undefined && version !== CONTRACT_VERSION) return errorResponse(c, 'contract_mismatch') // EN5
    const email = c.req.header(STORE_USER_HEADER)?.toLowerCase()
    // 起きない(Worker はいつもヘッダーを付ける)。付いていなければ閉じる側に倒す
    if (!email) return errorResponse(c, 'forbidden')
    // EN6・EN7(引きと作るを 1 つの tx で)
    const user = transactOk(db, (t) => {
      const found = t.first(userByEmail(email))
      if (found) return found
      t.run(insertUser(email, nameOf(email), nowIso()))
      return must(t.first(userByEmail(email)), '今足した')
    })
    c.set('user', user)
    c.set('db', db)
    c.set('via', c.req.header(VIA_HEADER) === 'mcp' ? 'mcp' : 'screen')
    await next()
  }
