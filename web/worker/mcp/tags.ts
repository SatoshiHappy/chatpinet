// タグのツール(テーブル TG を名前で。基盤 §10.1: rename_tag・merge_tags・delete_tag)。タグは名前で受けて名前で返す(§2.14)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { Res } from '../../shared/contracts'
import { pathOf } from '../../shared/contracts/paths'
import { tagName } from '../../shared/field-types'
import { must } from '../../shared/must'
import { REPLACE, tool, type Call } from './call'
import { okBody, tagIdsOf } from './names'

const tagArg = z.string().describe('タグの今の名前')

export function registerTagTools(server: McpServer, call: Call) {
  // 返す名前は保存した形(前後の空白を除く = tagName。成功したなら名前は合っている)
  const done = (r: Awaited<ReturnType<Call>>, tag: string) => {
    okBody<Res<'PATCH /api/tags/:tagId'>>(null, r)
    return { tag: tagName(tag) ?? tag }
  }

  server.registerTool(
    'rename_tag',
    {
      description: 'タグの名前を変える。付いた全部のレコードの表示が変わる(レコードのバージョンと履歴は変わらない。履歴は書いた時の名前のまま)。ほかのタグと同じ名前にはできない(duplicate_name。まとめるときは merge_tags)。',
      inputSchema: { tag: tagArg, name: z.string().describe('新しい名前(前後の空白を除く・1〜100 文字・カンマなし)') },
      annotations: REPLACE,
    },
    tool(async ({ tag, name }) => {
      const [tagId] = await tagIdsOf(call, [tag])
      return done(await call(pathOf('PATCH /api/tags/:tagId', { tagId: must(tagId, '1 つの名前') }), { method: 'PATCH', json: { name } }), name)
    }),
  )

  server.registerTool(
    'merge_tags',
    {
      description: 'タグ tag を into にまとめる。tag が付いたレコードは tag を外して into を付けて書き直す(各レコードのバージョンが上がり、履歴に残る)。保存条件の tag も into に直す。',
      inputSchema: { tag: tagArg.describe('まとめる元のタグの名前'), into: z.string().describe('まとめる先のタグの名前') },
      annotations: REPLACE,
    },
    tool(async ({ tag, into }) => {
      const [from, to] = await tagIdsOf(call, [tag, into])
      return done(await call(pathOf('POST /api/tags/:tagId/merge', { tagId: must(from, '2 つの名前') }), { method: 'POST', json: { intoTagId: to } }), into)
    }),
  )

  server.registerTool(
    'delete_tag',
    {
      description: 'タグを全部のレコードから外す(各レコードのバージョンが上がり、履歴に残る。消したレコードは直さない)。保存条件のそのタグの条件は直さない(付いている = tag は何にも当たらず、付いていない = not_tag は全部に当たる)。',
      inputSchema: { tag: tagArg },
      annotations: REPLACE,
    },
    tool(async ({ tag }) => {
      const [tagId] = await tagIdsOf(call, [tag])
      return done(await call(pathOf('DELETE /api/tags/:tagId', { tagId: must(tagId, '1 つの名前') }), { method: 'DELETE' }), tag)
    }),
  )
}
