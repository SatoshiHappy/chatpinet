// DO の名前と移行の段取りの計算(基盤 §3)。DB に触れない

/** 今の DO の名前(基盤 §3)。本番の要求はみなこの DO に届く。戻し・切り替えは、この 1 行を次の番号に替えて出す */
export const CURRENT_STORE = 'main-4'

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

/**
 * 当てた移行(か取り込みファイルの移行の一覧)が、コードの移行の頭からの並びか。違えばコードの知らない移行がある
 * (新しいバージョンの後に前のバージョンを出した)ので、そのまま動かさない。並びなら、残りは code.slice(applied.length)
 */
export const isPrefix = (applied: readonly string[], code: readonly string[]) => applied.length <= code.length && applied.every((x, i) => x === code[i])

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
