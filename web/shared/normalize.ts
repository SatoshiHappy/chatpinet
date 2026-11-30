// 検索用の文字列と検索語の正規化(データモデル §2 の 13。正本はこの 1 か所)。NFKC で全角と半角をそろえ、カタカナをひらがなにする。
// 規則を変えたら worker/db/search.ts の SEARCH_VERSION を上げる(DO が起きたときに検索用の文字列を全部作り直す = 基盤 §6 の代償)
export function normalizeText(s: string): string {
  return s.normalize('NFKC').replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
}

/** trigram で探せる最短の長さ(これより短い語は LIKE で探す) */
export const TRIGRAM_MIN = 3
