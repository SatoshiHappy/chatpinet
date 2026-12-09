// 誤りのコードの目録(基盤 §10)。誤りの応答は { error: コード, detail? }。状態の番号はこの表だけが決める(ルーターは番号を書かない)
export const ERROR_STATUS = {
  invalid_body: 400, // 体が JSON でない・壊れた JSON・形が契約に合わない
  invalid_query: 400, // 問い合わせの値が契約に合わない
  unknown_field: 400, // そのモジュールに無いフィールド(detail = フィールドの一覧。要求 R9)
  invalid_value: 400, // フィールドの型の検査に通らない値(データモデル §2 の 6・7)
  invalid_condition: 400, // 条件木と並びの指す先・演算子と型・値が合わない(テーブル CD の CD2〜CD4)
  invalid_records: 400, // まとめて作るの中に断る件がある(テーブル BK の BK5)
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  contract_mismatch: 409, // 画面の契約の版が違う(テーブル EN の EN5)
  version_conflict: 409, // 読んだ後にほかの人が書いた(データモデル §2 の 12)
  duplicate_request: 409, // 同じリクエスト ID で違う体を送った(テーブル BK の BK3)
  duplicate_name: 409, // 同じ親の中で名前・ラベルが重なる(モジュール・ブロック・フィールド・選択肢。廃止したものを含む = §2 の 5・テーブル DF3)
  view_outdated: 409, // ビューを保存したときのブリッジのバージョンが今と違う(テーブル BR の BR3。作り直しが要る)
  internal: 500,
} as const

export type ErrorCode = keyof typeof ERROR_STATUS

/**
 * MCP のツールだけが返す断りのコード(HTTP の状態の番号を持たない。ツールの応答の isError で返す)。
 * 名前を id に直すときの断り(データモデル テーブル MN)と、引数の組み合わせの断り(テーブル SR・ツールの型に合わない引数)
 */
export type McpOnlyErrorCode = 'unknown_module' | 'unknown_option' | 'unknown_tag' | 'unknown_saved_search' | 'unknown_view' | 'invalid_arguments'
export type ErrorBody = { error: ErrorCode; detail?: unknown }

/** unknown_field の detail(テーブル RW の RW4)。fields = そのモジュールのフィールドの全部(GET /api/modules と同じ形。廃止を含む) */
export type UnknownFieldDetail = { unknown: string[]; fields: unknown[] }
/** invalid_value の detail(テーブル RW の RW5)。fieldIds = 合わなかったフィールドの id(10 進の文字)、tags = 断ったタグ(送った文字のまま)。行の形の断り(テーブル LY の LY3〜LY6)は別の形 { rowLayout: 理由 }(MCP の update_module がそのまま返す) */
export type InvalidValueDetail = { fieldIds: string[]; tags: string[] }
/** invalid_condition の detail(テーブル CD)。path = 体の中の場所(例 `condition.children.0.field`・`sortField`)。木の全部の葉を見て全部入れる */
export type InvalidConditionDetail = { issues: { path: string; reason: 'unknown_field' | 'unknown_tag' | 'op_not_allowed' | 'invalid_value' }[] }
/** invalid_records の detail(テーブル BK の BK5)。index = 送った件の 0 から数えた位置。error と detail はその件を 1 件で作ったときの断り(RW4・RW5) */
export type InvalidRecordsDetail = { records: { index: number; error: ErrorCode; detail?: unknown }[] }
/** duplicate_request の detail(テーブル BK の BK3)。前の結果の id とタイトル */
export type DuplicateRequestDetail = { records: { id: number; title: string }[] }
