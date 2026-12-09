// API の束ね(基盤 §1・§10)。DO の中で動く。ルーターを読むのはここだけ
import { Hono, type MiddlewareHandler } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { errorResponse, mount } from './http/define'
import { mcpHandler } from './mcp/server'
import { bulkRoutes } from './routes/bulk'
import { deletedRecordRoutes } from './routes/deleted-records'
import { meRoutes } from './routes/me'
import { moduleRoutes } from './routes/modules'
import { queryRoutes } from './routes/query'
import { recordRoutes } from './routes/records'
import { revisionRoutes } from './routes/revisions'
import { savedSearchRoutes } from './routes/saved-searches'
import { tagRoutes } from './routes/tags'
import { viewRoutes } from './routes/views'
import { userRoutes } from './routes/users'
import type { AppEnv } from './types'

export function buildApi(entry: MiddlewareHandler<AppEnv>) {
  const app = new Hono<AppEnv>()
  app.use('*', secureHeaders())
  // すべての API と MCP に掛ける(テーブル EN。例外の経路を作らない)
  app.use('*', entry)
  mount(app, [...meRoutes, ...moduleRoutes, ...recordRoutes, ...revisionRoutes, ...queryRoutes, ...savedSearchRoutes, ...userRoutes, ...bulkRoutes, ...deletedRecordRoutes, ...tagRoutes, ...viewRoutes])
  // MCP(基盤 §5)。中から上の API を呼ぶ。状態を持たない形なので POST だけを受ける(Streamable HTTP の規定どおりほかは 405)
  app.post('/mcp', mcpHandler(app))
  app.all('/mcp', (c) => c.body(null, 405, { Allow: 'POST' }))
  app.notFound((c) => errorResponse(c, 'not_found'))
  app.onError((err, c) => {
    // 中身(要求の値)は出さず、種類だけを記録する
    console.error('unhandled', err.name)
    return errorResponse(c, 'internal')
  })
  return app
}
