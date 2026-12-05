// タグのツール(テーブル TG を名前で。基盤 §10.1: rename_tag・merge_tags・delete_tag)。タグは名前で受けて名前で返す(§2.14)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { Res } from '../../shared/contracts'
import { pathOf } from '../../shared/contracts/paths'
import { tagName } from '../../shared/field-types'
import { REPLACE, refuse, tool, type Call } from './call'
import { okBody } from './names'

const tagArg = z.string().describe('タグの今の名前')

export function registerTagTools(server: McpServer, call: Call) {
  /** タグの名前(前後の空白を除く = VL20)→ id(使っていないタグも引く)。無ければ使っているタグの名前の一覧を付けて断る(MN9) */
  async function tagIds(...raw: string[]): Promise<number[]> {
    const tags = okBody<Res<'GET /api/tags'>>(null, await call(pathOf('GET /api/tags', {}))).tags
    const byName = new Map(tags.map((t) => [t.name, t.id]))
    const names = raw.map((n) => tagName(n) ?? n)
    const unknown = [...new Set(names)].filter((n) => !byName.has(n))
    if (unknown.length > 0) refuse('unknown_tag', { unknown, tags: tags.filter((t) => t.used).map((t) => t.name) }, 'tags の名前から選び直す')
    return names.map((n) => byName.get(n) as number)
  }
  const done = (r: Awaited<ReturnType<Call>>, tag: string) => (okBody<Res<'PATCH /api/tags/:tagId'>>(null, r), { tag })

  server.registerTool(
    'rename_tag',
    {
      description: 'タグの名前を変える。付いた全部のレコードの表示が変わる(レコードの版と履歴は変わらない。履歴は書いた時の名前のまま)。ほかのタグと同じ名前にはできない(duplicate_name。まとめるときは merge_tags)。',
      inputSchema: { tag: tagArg, name: z.string().describe('新しい名前(前後の空白を除く・1〜100 文字・カンマなし)') },
      annotations: REPLACE,
    },
    tool(async ({ tag, name }) => {
      const [id] = await tagIds(tag)
      return done(await call(pathOf('PATCH /api/tags/:tagId', { tagId: id as number }), { method: 'PATCH', json: { name } }), name.trim())
    }),
  )

  server.registerTool(
    'merge_tags',
    {
      description: 'タグ tag を into にまとめる。tag が付いたレコードは tag を外して into を付けて書き直す(各レコードの版が上がり、履歴に残る)。保存条件の tag も into に直す。',
      inputSchema: { tag: tagArg.describe('まとめる元のタグの名前'), into: z.string().describe('まとめる先のタグの名前') },
      annotations: REPLACE,
    },
    tool(async ({ tag, into }) => {
      const [from, to] = await tagIds(tag, into)
      return done(await call(pathOf('POST /api/tags/:tagId/merge', { tagId: from as number }), { method: 'POST', json: { intoTagId: to } }), into)
    }),
  )

  server.registerTool(
    'delete_tag',
    {
      description: 'タグを全部のレコードから外す(各レコードの版が上がり、履歴に残る。消したレコードは直さない)。保存条件のそのタグの条件は何にも当たらなくなる。',
      inputSchema: { tag: tagArg },
      annotations: REPLACE,
    },
    tool(async ({ tag }) => {
      const [id] = await tagIds(tag)
      return done(await call(pathOf('DELETE /api/tags/:tagId', { tagId: id as number }), { method: 'DELETE' }), tag)
    }),
  )
}
