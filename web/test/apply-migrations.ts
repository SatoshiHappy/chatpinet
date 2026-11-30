// 今の DO を取り込みファイルから生まれさせる(基盤 §3: まっさらな DO は取り込みファイルからだけ生まれる)。行の無いファイル(blank)なので、
// 最初の呼び出しで移行を全部当てる(本番と同じ関数)。テストのファイルごとに置き直す(DO が既にあればファイルは読まれない)
import { env } from 'cloudflare:test'
import { CURRENT_STORE } from '../worker/domain/store'
import { blankImport } from './helpers'

await env.OPS.put(`imports/${CURRENT_STORE}.json`, JSON.stringify(blankImport))
