// エージェント専用の入口(データモデル テーブル AG)を行ごとに通す。名前つきの入口 AgentEntry を、サービスバインディングと同じく entrypoint で呼ぶ(aisee の test/agent-entry.test.ts と同じ形)
import { env, exports } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { agentFront, isAgentEmail } from '../worker/agent'
import { AGENT_MEMBER_HEADER, STORE_USER_HEADER, VIA_HEADER } from '../worker/http/via'
import { query } from './db'
import { addModule, ORIGIN, request, serveTestCerts } from './helpers'

const ALICE = 'alice@example.com'
/** 一覧にも DO にも居ない人 */
const ERIN = 'erin@example.com'

beforeEach(() => serveTestCerts())

const entry = (exports as unknown as { AgentEntry: Fetcher }).AgentEntry

let rpcId = 0
/** 専用の入口へ MCP の JSON-RPC を送る(バインディングの呼び手と同じ形。Access の証明も Origin も付けない) */
function agentRpc(method: string, params: unknown, opts: { email?: string | null; path?: string; headers?: Record<string, string> } = {}) {
  const { email = ALICE, path = '/mcp', headers = {} } = opts
  return entry.fetch(
    new Request(`https://chatpinet.internal${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(email === null ? {} : { [AGENT_MEMBER_HEADER]: email }),
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
    }),
  )
}

/** 利用者の名前の一覧(名前はメールの @ の前 = EN7。運用でない API で読む) */
const userNames = async () => (await (await request('/api/users', { as: ALICE })).json<{ users: { name: string }[] }>()).users.map((u) => u.name)
/** この試しにだけ出る人(一覧にあり、DO にまだ居ない) */
const DAVE = 'dave@example.com'

describe('テーブル AG', () => {
  it('AG1 /mcp でないパス → 404', async () => {
    const res = await agentRpc('tools/list', {}, { path: '/api/me' })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })

  it('AG2 メールの見出しが無い・空 → 401', async () => {
    expect((await agentRpc('tools/list', {}, { email: null })).status).toBe(401)
    expect((await agentRpc('tools/list', {}, { email: '  ' })).status).toBe(401)
  })

  it('AG3 一覧に無いメール → 403(公開の入口と同じ応答の見出しを付ける)', async () => {
    const res = await agentRpc('tools/list', {}, { email: 'carol@example.com' })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden' })
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('AG3 一覧との比べ方: 前後の空白を除き、大小の字を区別しない(一覧の側も、渡すメールの側も)', () => {
    expect(isAgentEmail('  BOB@example.COM ', 'alice@example.com, Bob@Example.com')).toBe(true)
    expect(isAgentEmail('carol@example.com', 'alice@example.com, Bob@Example.com')).toBe(false)
    expect(isAgentEmail(ALICE, undefined)).toBe(false)
  })

  it('AG3 秘密の値が無い・空 → 一覧のメールでも 403(誰も通さない)', async () => {
    const call = (list: string | undefined) =>
      agentFront.request(`${ORIGIN}/mcp`, { method: 'POST', headers: { [AGENT_MEMBER_HEADER]: ALICE } }, { ...env, AGENT_EMAILS: list })
    for (const list of [undefined, '', ' , ']) expect((await call(list)).status).toBe(403)
  })

  it('AG4 DO に届かない → 500(テーブル EN の EN3)', async () => {
    const broken = { getByName: () => ({ fetch: () => Promise.reject(new Error('down')) }) }
    const res = await agentFront.request(`${ORIGIN}/mcp`, { method: 'POST', headers: { [AGENT_MEMBER_HEADER]: ALICE } }, { ...env, STORE: broken as never })
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'internal' })
  })

  it('AG4 一覧のメール → 公開の入口と同じ MCP のツールの一覧を返す', async () => {
    const res = await agentRpc('tools/list', {})
    expect(res.status).toBe(200)
    const names = (await res.json<{ result: { tools: { name: string }[] } }>()).result.tools.map((t) => t.name)
    expect(names).toContain('search_records')
  })

  it('AG4 メールは空白を除き小文字にして、その人として DO に渡す。初めての人は行を作る(EN7)。要求が付けた x-chatpinet-user は効かない', async () => {
    const res = await agentRpc('tools/list', {}, { email: `  ${DAVE.toUpperCase()} `, headers: { [STORE_USER_HEADER]: ALICE } })
    expect(res.status).toBe(200)
    // 付けた ALICE としてでなく、見出しの DAVE として DO が受けた(DAVE の行ができる)
    expect(await userNames()).toContain('dave')
  })

  it('AG4 書き込みの入口は MCP の中の呼び出しが付ける mcp のまま。要求が付けた x-chatpinet-via は効かない(chatpimaru の基盤 §6 の 5)', async () => {
    await addModule('agent_notes')
    const res = await agentRpc('tools/call', { name: 'create_record', arguments: { module: 'agent_notes', title: 'エージェントから' } }, { headers: { [VIA_HEADER]: 'screen' } })
    expect(res.status).toBe(200)
    const body = await res.json<{ result: { isError?: boolean; content: { text: string }[] } }>()
    expect(body.result.isError ?? false).toBe(false)
    const { id } = JSON.parse(body.result.content[0]!.text) as { id: number }
    // 履歴の行は API で見えない値(test/db.ts)
    expect(await query('SELECT via FROM record_revision WHERE record_id = ?', id)).toEqual([{ via: 'mcp' }])
  })
})

describe('公開の入口から専用の入口の扱いを受けられない(chatpimaru の基盤 §6 の守る条件)', () => {
  it('Worker の既定の入口(index.ts の fetch)に見出し x-agent-member-email を付けても、Access の証明が無ければ 401(配線まで通す)', async () => {
    const worker = (exports as unknown as { default: Fetcher }).default
    const res = await worker.fetch(new Request(`${ORIGIN}/mcp`, { method: 'POST', headers: { [AGENT_MEMBER_HEADER]: ALICE, 'content-type': 'application/json' }, body: '{}' }))
    expect(res.status).toBe(401)
  })

  it('公開の入口に見出し x-agent-member-email を付けても、Access の証明が無ければ 401', async () => {
    const res = await request('/mcp', { method: 'POST', as: null, version: null, headers: { [AGENT_MEMBER_HEADER]: ALICE, 'content-type': 'application/json' }, body: '{}' })
    expect(res.status).toBe(401)
  })

  it('公開の入口では見出し x-agent-member-email は人として効かない(証明のメールの人になる)', async () => {
    const res = await request('/mcp', {
      method: 'POST',
      as: ALICE,
      version: null,
      headers: { [AGENT_MEMBER_HEADER]: ERIN, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    })
    expect(res.status).toBe(200)
    expect(await userNames()).toContain('alice')
    expect(await userNames()).not.toContain('erin')
  })
})
