// Worker と DO の中のアプリの間のヘッダー(基盤 §1・データモデル テーブル EN)と、書き込みの入口(データモデル §2 の 10)
import type { Context } from 'hono'
import type { Actor, AppEnv } from '../types'

/** ログインした人のメール。Worker が JWT から必ず上書きして渡す(要求が付けた値は効かない) */
export const STORE_USER_HEADER = 'x-chatpinet-user'
/** 書き込みの入口。MCP が中から API を呼ぶときだけ付ける(Worker は外から来た同じヘッダーを消す) */
export const VIA_HEADER = 'x-chatpinet-via'
/** エージェント専用の入口(テーブル AG)で、呼び手が頼んだメンバーのメールを渡す見出し(chatpimaru の worker/apps と同じ名前) */
export const AGENT_MEMBER_HEADER = 'x-agent-member-email'

/** 書き込みの入口(MCP の中の呼び出しは via = mcp。AI の名前は取っていない = いつも null) */
export const actorOf = (c: Context<AppEnv>): Actor => ({ userId: c.get('user').id, via: c.get('via'), client: null })
