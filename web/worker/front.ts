// Worker の受け付け(データモデル テーブル EN の EN1〜EN3。基盤 §1): JWT の検証 → 今の DO に要求を渡す(JWT の後は forwardToStore。エージェント専用の入口 = テーブル AG も使う)。
// API の本体(CSRF・契約の版・user・ルーター)は DO の中のアプリ(worker/app.ts)。DO が応答を返したら、そのまま返す
import { type Context, Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { verifiedEmail } from './auth'
import { CURRENT_STORE } from './domain/store'
import { errorResponse } from './http/define'
import { STORE_USER_HEADER, VIA_HEADER } from './http/via'
import { storeStub } from './store'
import type { Bindings } from './types'

export const front = new Hono<{ Bindings: Bindings }>()

front.use('*', secureHeaders())

front.all('*', async (c) => {
  // EN1・EN2(公開鍵を取れないなどは投げて onError の 500)
  const email = await verifiedEmail(c.req.header('cf-access-jwt-assertion'), c.env.ACCESS_TEAM_DOMAIN, c.env.ACCESS_AUD)
  if (!email) return errorResponse(c, 'unauthenticated')
  return forwardToStore(c, email)
})

/**
 * 人(メール)を決めた要求を、今の DO に渡す(公開の入口のテーブル EN の EN3 以降と、エージェント専用の入口のテーブル AG の AG4 が共に使う)。
 * DO が応答を返したら、そのまま返す
 */
export async function forwardToStore(c: Context<{ Bindings: Bindings }>, email: string): Promise<Response> {
  // 人は必ず上書きして渡す。入口のヘッダーは外からは付けさせない(MCP の中の呼び出しだけが DO の中で付ける)
  const headers = new Headers(c.req.raw.headers)
  headers.set(STORE_USER_HEADER, email)
  headers.delete(VIA_HEADER)
  let res: Response
  try {
    res = await storeStub(c.env, CURRENT_STORE).fetch(new Request(c.req.raw, { headers }))
  } catch (e) {
    // EN3・AG4(中身は出さず、種類だけを記録する)
    console.error('store_do_failed', e instanceof Error ? e.name : 'unknown')
    return errorResponse(c, 'internal')
  }
  return new Response(res.body, res)
}

front.onError((err, c) => {
  console.error('unhandled', err.name)
  return errorResponse(c, 'internal')
})
