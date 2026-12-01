// MCP(基盤 §5)。ツールは画面の API を DO の中から呼ぶ薄いツールにし、規則(値の検査・履歴・競合)は API の 1 か所に置いたまま写さない。
// MCP は名前で受け、ここで id に直す(データモデル §2 の 4)。知らないフィールドの名前は黙って足さず、フィールドの一覧を付けて断る(要求 R9)。
// スライス 0 のツールは仮の名前(ツールの一覧はスライス 3 で決める = 基盤 §10)
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { Context, Hono } from 'hono'
import { z } from 'zod'
import type { Res } from '../../shared/contracts'
import { pathOf } from '../../shared/contracts/paths'
import { STORE_USER_HEADER, VIA_HEADER } from '../http/via'
import type { AppEnv } from '../types'

type Api = Hono<AppEnv>
type Reply = { status: number; body: unknown }

const text = (payload: unknown, isError: boolean): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(payload) }], isError })

/** 画面の API を、受けた要求と同じ人で呼ぶ(入口のヘッダーは mcp) */
function caller(api: Api, c: Context<AppEnv>) {
  const origin = new URL(c.req.url).origin
  return async (path: string, init: { method?: string; json?: unknown } = {}): Promise<Reply> => {
    const headers = new Headers({ origin, [VIA_HEADER]: 'mcp', [STORE_USER_HEADER]: c.get('user').email })
    if (init.json !== undefined) headers.set('content-type', 'application/json')
    const res = await api.request(`${origin}${path}`, { method: init.method ?? 'GET', headers, body: init.json === undefined ? undefined : JSON.stringify(init.json) }, c.env)
    const raw = await res.text()
    let body: unknown = raw
    try {
      body = raw === '' ? null : JSON.parse(raw)
    } catch {
      // 中の API は JSON を返す。読めなければ文字のまま返す
    }
    return { status: res.status, body }
  }
}

type Modules = Res<'GET /api/modules'>['modules']

/**
 * AI の候補にするのは有効なモジュールとフィールドだけ(廃止は候補から外す = データモデル §2 の 9・テーブル VS)。
 * 廃止したものの名前は、知らない名前と同じく断る(選び直させる)
 */
const activeModules = (ms: Modules) => ms.filter((m) => !m.archived).map((m) => ({ ...m, fields: m.fields.filter((f) => !f.archived) }))

/** 定義を AI に渡す形(名前で選べるようにする) */
const describeModule = (m: Modules[number]) => ({
  name: m.name,
  label: m.label,
  description: m.description,
  fields: m.fields.map((f) => ({ name: f.name, label: f.label, description: f.description, type: f.type })),
})

/** 名前で有効なモジュールを引く(無ければ AI に選び直させるためモジュールの一覧を付けて断る) */
function findModule(all: Modules, name: string): Modules[number] | CallToolResult {
  const ms = activeModules(all)
  return ms.find((x) => x.name === name) ?? text({ error: 'unknown_module', modules: ms.map((x) => ({ name: x.name, label: x.label })) }, true)
}
const isModule = (m: Modules[number] | CallToolResult): m is Modules[number] => 'fields' in m

/** レコードの値のキー(フィールドの id)を名前に直す(知らない id はそのまま) */
function fieldNamer(ms: Modules, moduleId: number) {
  const mod = ms.find((x) => x.id === moduleId)
  const names = new Map((mod?.fields ?? []).map((f) => [String(f.id), f.name]))
  const name = (fieldId: string | number) => names.get(String(fieldId)) ?? fieldId
  const keys = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [name(k), v]))
  return { module: mod?.name, name, keys }
}

function buildServer(call: ReturnType<typeof caller>) {
  const server = new McpServer({ name: 'chatpinet', version: '0.0.1' })
  const read = { readOnlyHint: true }

  const modules = async (): Promise<Modules | Reply> => {
    const r = await call(pathOf('GET /api/modules', {}))
    return r.status === 200 ? (r.body as Res<'GET /api/modules'>).modules : r
  }

  server.registerTool(
    'list_modules',
    {
      description: 'モジュール(レコードの種類)と、それぞれのフィールド(項目)の名前・意味・型の一覧。レコードを登録する前に必ず読み、既にあるフィールドの名前だけを使う。',
      annotations: read,
    },
    async () => {
      const ms = await modules()
      if (!Array.isArray(ms)) return text(ms, true)
      return text({ modules: activeModules(ms).map(describeModule) }, false)
    },
  )

  server.registerTool(
    'create_module',
    {
      description: 'モジュール(レコードの種類)を足す。先に list_modules で同じ意味のモジュールが無いかを確かめる。name は英小文字・数字・_(先頭は英小文字)。',
      inputSchema: { name: z.string(), label: z.string().describe('画面に出す名前'), description: z.string().optional().describe('何を入れるモジュールか(AI への説明)') },
    },
    async ({ name, label, description }) => {
      const r = await call(pathOf('POST /api/modules', {}), { method: 'POST', json: { name, label, description } })
      return text(r, r.status >= 400)
    },
  )

  server.registerTool(
    'add_field',
    {
      description:
        'モジュールにフィールド(項目)を足す。足す前に list_modules でそのモジュールのフィールドを読み、同じ意味のものがあれば足さずにそれを使う。今の型は text だけ。name は英小文字・数字・_。',
      inputSchema: { module: z.string().describe('モジュールの name'), name: z.string(), label: z.string(), description: z.string().optional().describe('何を入れるか・単位(AI への説明)') },
    },
    async ({ module, name, label, description }) => {
      const ms = await modules()
      if (!Array.isArray(ms)) return text(ms, true)
      const m = findModule(ms, module)
      if (!isModule(m)) return m
      const r = await call(pathOf('POST /api/modules/:moduleId/fields', { moduleId: m.id }), { method: 'POST', json: { name, label, description, type: 'text' } })
      return text(r, r.status >= 400)
    },
  )

  server.registerTool(
    'create_record',
    {
      description:
        'レコードを 1 件登録する。module と values のキーは list_modules の name をそのまま使う。知らないフィールドの名前は足さずに断る(そのときは応答のフィールドの一覧から選び直す)。値が無いフィールドは省く。',
      inputSchema: {
        module: z.string().describe('モジュールの name'),
        title: z.string().describe('タイトル'),
        body: z.string().optional().describe('本文(Markdown)'),
        values: z.record(z.string(), z.string()).optional().describe('フィールドの name → 値'),
      },
    },
    async ({ module, title, body, values }) => {
      const ms = await modules()
      if (!Array.isArray(ms)) return text(ms, true)
      const m = findModule(ms, module)
      if (!isModule(m)) return m
      const byName = new Map(m.fields.map((f) => [f.name, f]))
      const unknown = Object.keys(values ?? {}).filter((k) => !byName.has(k))
      if (unknown.length > 0) return text({ error: 'unknown_field', unknown, fields: describeModule(m).fields }, true)
      const vals = Object.fromEntries(Object.entries(values ?? {}).map(([k, v]) => [String(byName.get(k)?.id), v]))
      const r = await call(pathOf('POST /api/modules/:moduleId/records', { moduleId: m.id }), { method: 'POST', json: { title, body, vals } })
      return text(r, r.status >= 400)
    },
  )

  server.registerTool(
    'search_records',
    {
      description: 'タイトル・本文・タグを全文検索する(消したレコードは出ない)。module を渡すとそのモジュールに絞る。',
      inputSchema: { query: z.string().min(1), module: z.string().optional().describe('モジュールの name') },
      annotations: read,
    },
    async ({ query, module }) => {
      const params = new URLSearchParams({ q: query })
      if (module !== undefined) {
        const ms = await modules()
        if (!Array.isArray(ms)) return text(ms, true)
        const m = findModule(ms, module)
        if (!isModule(m)) return m
        params.set('moduleId', String(m.id))
      }
      const r = await call(`${pathOf('GET /api/search', {})}?${params}`)
      return text(r, r.status >= 400)
    },
  )

  server.registerTool(
    'get_record',
    {
      description: 'レコード 1 件(タイトル・本文・フィールドの値。値のキーはフィールドの name)。',
      inputSchema: { id: z.number().int().positive() },
      annotations: read,
    },
    async ({ id }) => {
      const r = await call(pathOf('GET /api/records/:recordId', { recordId: id }))
      if (r.status !== 200) return text(r, true)
      const rec = r.body as Res<'GET /api/records/:recordId'>
      const ms = await modules()
      if (!Array.isArray(ms)) return text(ms, true)
      const named = fieldNamer(ms, rec.moduleId)
      // 廃止したフィールドの値は出さない(画面の詳細と同じ = テーブル VS の VS4)
      const archived = new Set((ms.find((m) => m.id === rec.moduleId)?.fields ?? []).filter((f) => f.archived).map((f) => String(f.id)))
      const vals = Object.fromEntries(Object.entries(rec.vals).filter(([k]) => !archived.has(k)))
      return text({ id: rec.id, module: named.module, title: rec.title, body: rec.body, values: named.keys(vals), version: rec.version, updatedAt: rec.updatedAt }, false)
    },
  )

  server.registerTool(
    'list_revisions',
    {
      description:
        'レコードの変更の履歴(古い順。各バージョンの内容の全体)。消したレコードも読める(get_record が not_found を返したレコードは、ここで deleted を確かめる)。戻すときは、戻したいバージョンの version と、応答の version(今のバージョン)を restore_record に渡す。',
      inputSchema: { id: z.number().int().positive().describe('レコードの id') },
      annotations: read,
    },
    async ({ id }) => {
      const r = await call(pathOf('GET /api/records/:recordId/revisions', { recordId: id }))
      if (r.status !== 200) return text(r, true)
      const list = r.body as Res<'GET /api/records/:recordId/revisions'>
      const ms = await modules()
      if (!Array.isArray(ms)) return text(ms, true)
      const named = fieldNamer(ms, list.moduleId)
      return text(
        {
          id: list.recordId,
          module: named.module,
          version: list.version,
          deleted: list.deleted,
          revisions: list.revisions.map((x) => ({
            version: x.version,
            action: x.action,
            via: x.via,
            client: x.client,
            createdAt: x.createdAt,
            title: x.snapshot.title,
            body: x.snapshot.body,
            values: named.keys(x.snapshot.vals),
            notes: named.keys(x.snapshot.notes),
            tagIds: x.snapshot.tagIds,
            refs: x.snapshot.refs.map((ref) => ({ field: named.name(ref.fieldId), recordId: ref.targetRecordId })),
          })),
        },
        false,
      )
    },
  )

  server.registerTool(
    'restore_record',
    {
      description:
        'レコードを履歴のあるバージョンの内容(タイトル・本文・値・補足・タグ・関連)に戻す。消したレコードも戻せる。戻すのも新しいバージョンになる(履歴は消えない)。先に list_revisions を読み、version = 戻したいバージョン、baseVersion = list_revisions の応答の version(今のバージョン)を渡す。今のバージョンが変わっていれば version_conflict で断る。',
      inputSchema: {
        id: z.number().int().positive().describe('レコードの id'),
        version: z.number().int().positive().describe('戻したいバージョン'),
        baseVersion: z.number().int().positive().describe('今のバージョン(list_revisions の version)'),
      },
    },
    async ({ id, version, baseVersion }) => {
      const r = await call(pathOf('POST /api/records/:recordId/restore', { recordId: id }), { method: 'POST', json: { version, baseVersion } })
      return text(r, r.status >= 400)
    },
  )
  return server
}

/** POST /mcp。状態を持たない形(要求ごとにサーバーを作る)・JSON で応答する */
export function mcpHandler(api: Api) {
  return async (c: Context<AppEnv>) => {
    const server = buildServer(caller(api, c))
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    await server.connect(transport)
    return transport.handleRequest(c.req.raw)
  }
}
