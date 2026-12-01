// 検索用の文字列と検索語の正規化(データモデル §2 の 13。正本はこの 1 か所)。NFKC で全角と半角をそろえ、カタカナをひらがなにし、小文字にする
// (trigram の MATCH と短い語の LIKE で大文字小文字の扱いをそろえる)。
// 規則を変えたら worker/db/search.ts の SEARCH_VERSION を上げる(DO が起きたときに検索用の文字列を全部作り直す = 基盤 §6 の代償)
export function normalizeText(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .toLowerCase()
}

/** trigram で探せる最短の長さ(これより短い語は LIKE で探す) */
export const TRIGRAM_MIN = 3
/** 検索語の語の数の上限(v1 と同じ。全体の検索・条件の text と含むの葉) */
export const TERMS_MAX = 20

/** 検索語を正規化して空白で語に分ける(§2 の 13。NFKC で全角の空白は半角になる)。空白だけなら空の配列 */
export function splitTerms(s: string): string[] {
  return normalizeText(s)
    .split(/\s+/)
    .filter((t) => t !== '')
}
