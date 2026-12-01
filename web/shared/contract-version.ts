// 契約のバージョン(基盤 §10・データモデル テーブル EN の EN5)。画面は呼び出しごとにヘッダーで送り、API は違えば 409 で断る(開いたままの古い画面に読み込み直させる)。
// 値は契約(shared/contracts/)の入力・応答の形の hash の頭 12 字。形を変えて値が古いままなら test/contracts.test.ts が落ち、入れる値を出す。
// zod を持たない(画面の束に入れるため)
export const CONTRACT_VERSION = 'a9756c49050c'
export const CONTRACT_VERSION_HEADER = 'X-Contract-Version'
