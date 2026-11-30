// 日時の基礎(画面と Worker の両方がここだけを使う)。日時は UTC の ISO 8601 の文字列で持つ(データモデル §1)
export const nowIso = () => new Date().toISOString()
