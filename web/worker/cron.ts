// 10 分おきの Cron(基盤 §8): 毎日の書き出しの時刻なら今の DO に書き出させる。imports/ に取り込みファイルがあれば、その名前の DO を起こして
// 取り込ませる(復元の試し・切り替え。運用のために HTTP の API を足さない)。運用のバケットを読むのはこのファイルと worker/store.ts だけ(lint)
import { CURRENT_STORE, isDailyExportSlot, isWakeable } from './domain/store'
import { storeStub } from './store'
import type { Bindings } from './types'

/** wrangler.jsonc の triggers.crons と同じ値(test/store.test.ts が比べる) */
export const CRON = '*/10 * * * *'

export async function runCron(env: Bindings, scheduledTime: number): Promise<void> {
  const failures: unknown[] = []
  const listed = await env.OPS.list({ prefix: 'imports/', delimiter: '/' })
  for (const o of listed.objects) {
    const name = o.key.slice('imports/'.length).replace(/\.json$/, '')
    if (!o.key.endsWith('.json') || !isWakeable(name)) {
      console.error('cron_import_name_invalid', o.key)
      continue
    }
    try {
      await storeStub(env, name).exportNow()
    } catch (e) {
      console.error('cron_import_failed', name, e instanceof Error ? e.message : 'unknown')
      failures.push(e)
    }
  }
  if (isDailyExportSlot(scheduledTime)) {
    try {
      await storeStub(env, CURRENT_STORE).exportNow()
    } catch (e) {
      console.error('daily_export_failed', e instanceof Error ? e.message : 'unknown')
      failures.push(e)
    }
  }
  // 投げて Cron の失敗として残す(やり直さない。次の回か次の日が拾う)
  if (failures.length > 0) throw failures[0]
}
