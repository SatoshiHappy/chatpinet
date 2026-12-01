-- まとめて作る(MCP の create_records)の送り直しを見分ける(データモデル §1・テーブル BK)。行は消さない(§2 の 3)
CREATE TABLE bulk_request (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES user (id),
  request_id TEXT NOT NULL CHECK (length(request_id) BETWEEN 1 AND 100),
  body_hash TEXT NOT NULL CHECK (length(body_hash) = 64),
  result TEXT NOT NULL CHECK (json_valid(result) AND json_type(result) = 'object'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, request_id)
) STRICT;
