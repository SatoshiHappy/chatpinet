import type { Db } from './db/run'

export type User = { id: number; email: string; name: string }

import type { Via } from './db/revisions'

/** 画面と MCP の書き込みの入口(取り込みは API を通らない) */
export type ApiVia = Exclude<Via, 'import'>
/** 書き込みの入口(データモデル §2 の 10)。client = AI の名前(取れなければ null) */
export type Actor = { userId: number; via: ApiVia; client: string | null }

// wrangler.jsonc の vars・束縛は worker-configuration.d.ts の Env。
// AGENT_EMAILS = エージェント専用の入口で通すメールの一覧(コンマ区切り。データモデル テーブル AG)。`wrangler secret` だけに置き、secrets.required に入れない(無ければ誰も通さない = AG3)
export type Bindings = Env & { AGENT_EMAILS?: string }

export type AppEnv = {
  Bindings: Bindings
  // db = DO のストレージ(受け付け = worker/auth.ts の storeEntry が入れる)。API は env から DB を取らない
  Variables: { user: User; db: Db; via: ApiVia }
}
