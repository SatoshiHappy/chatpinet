// DO の名前と移行の段取りの計算(基盤 §3)。DB に触れない

/** 今の DO の名前(基盤 §3)。本番の要求はみなこの DO に届く。戻し・切り替えは、この 1 行を次の番号に替えて出す */
export const CURRENT_STORE = 'main-1'

/** DO の名前 = `main-<通し番号>`。形が違えば null */
export function storeNumber(name: string): number | null {
  const m = name.match(/^main-([1-9]\d{0,5})$/)
  return m ? Number(m[1]) : null
}

/** Cron が取り込みファイルで起こしてよい名前(今の名前と、それより大きい番号 = 復元の試し・切り替えの先) */
export function isWakeable(name: string, current: string = CURRENT_STORE): boolean {
  const n = storeNumber(name)
  const now = storeNumber(current)
  return n !== null && now !== null && n >= now
}

/** a が b の頭からの並び(a = b の先頭の a.length 個)か */
const isPrefix = (a: readonly string[], b: readonly string[]) => a.length <= b.length && a.every((x, i) => x === b[i])

/**
 * 表がある DO の移行の段取り。当てた移行がコードの移行の頭からの並びでなければ unknown(コードの知らない移行の行がある
 * = 新しい版の後に前の版を出した。投げる)。そうでなければ、まだ当てていない移行を返す
 */
export function migrationPlan(applied: readonly string[], code: readonly string[]): { kind: 'unknown' } | { kind: 'ok'; pending: string[] } {
  if (!isPrefix(applied, code)) return { kind: 'unknown' }
  return { kind: 'ok', pending: code.slice(applied.length) }
}

/** 取り込みファイルの移行の一覧が、コードの移行の頭からの並びか(違えば理由) */
export function importRefusal(migrations: readonly string[], code: readonly string[]): string | null {
  return isPrefix(migrations, code) ? null : 'migrations_not_prefix'
}

/** 毎日の書き出しの時刻(UTC の時。18 時 = 日本時間の 3 時)。10 分おきの Cron のうち、この時の最初の回(0〜9 分)で書き出す */
export const DAILY_EXPORT_HOUR_UTC = 18

export const isDailyExportSlot = (scheduledTime: number) => {
  const d = new Date(scheduledTime)
  return d.getUTCHours() === DAILY_EXPORT_HOUR_UTC && d.getUTCMinutes() < 10
}

/** 書き出しが古すぎる(2 日)か。書き出しが無ければ古い(基盤 §8 の止まったことに気づく道) */
export const BACKUP_STALE_MS = 2 * 24 * 60 * 60 * 1000
export function isBackupStale(lastExportAt: string | null, now: number): boolean {
  if (lastExportAt === null) return true
  const t = Date.parse(lastExportAt)
  return Number.isNaN(t) || now - t > BACKUP_STALE_MS
}
