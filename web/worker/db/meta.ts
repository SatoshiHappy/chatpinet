// 器の目じるしの表(worker/db/store.ts の _chatpinet_meta)のうち、API が読む値
import { z } from 'zod'
import { read } from './run'

/** 最後に書き出しを置いた時刻(DO が書き出しの後に入れる。基盤 §8 の止まったことに気づく道) */
export const LAST_EXPORT_AT = 'last_export_at'

export const metaOf = read('SELECT value FROM _chatpinet_meta WHERE key = ?', z.strictObject({ value: z.string() }), (key: string) => [key])
