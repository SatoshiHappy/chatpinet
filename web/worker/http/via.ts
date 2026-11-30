// Worker と DO の中のアプリの間のヘッダー(基盤 §1・データモデル テーブル EN)
/** ログインした人のメール。Worker が JWT から必ず上書きして渡す(要求が付けた値は効かない) */
export const STORE_USER_HEADER = 'x-chatpinet-user'
/** 書き込みの入口。MCP が中から API を呼ぶときだけ付ける(Worker は外から来た同じヘッダーを消す) */
export const VIA_HEADER = 'x-chatpinet-via'
