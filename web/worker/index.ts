import { CRON, runCron } from './cron'
import { front } from './front'
import type { Bindings } from './types'

export { ChatpinetStore } from './store'

export default {
  fetch: front.fetch,
  // Access と表 EN を通らない受け口は、HTTP の口を持たないここだけ
  async scheduled(controller, env, ctx) {
    if (controller.cron !== CRON) {
      console.error('scheduled_unknown_cron', controller.cron)
      return
    }
    ctx.waitUntil(runCron(env, controller.scheduledTime))
  },
} satisfies ExportedHandler<Bindings>
