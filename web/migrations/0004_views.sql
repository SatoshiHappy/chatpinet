-- 実行時のビュー(基盤 §13・データモデル §2 の 18・テーブル VW・BR)。2026-12-08
-- saved_view = 今の名前・廃止・バージョン。内容(intent・html・uses)は同じ version の saved_view_revision の行が持つ(大きい HTML を 2 か所に持たない)。
-- 履歴の行はその時点の全体(名前・廃止を含む = レコードの履歴と同じ)。どちらも行を消さない(§2 の 3)
CREATE TABLE saved_view (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id INTEGER NOT NULL REFERENCES module (id),
  name TEXT NOT NULL CHECK (name <> ''),
  archived_at TEXT,
  version INTEGER NOT NULL CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (module_id, name),
  -- 今の version の履歴の行があること(作る・直すは同じ tx で両方を書くので、tx の終わりに見る)
  FOREIGN KEY (id, version) REFERENCES saved_view_revision (view_id, version) DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE TABLE saved_view_revision (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  view_id INTEGER NOT NULL REFERENCES saved_view (id),
  version INTEGER NOT NULL CHECK (version >= 1),
  name TEXT NOT NULL CHECK (name <> ''),
  archived INTEGER NOT NULL CHECK (archived IN (0, 1)),
  intent TEXT NOT NULL,
  html TEXT NOT NULL CHECK (html <> ''),
  -- 別名 → フィールドの id
  uses TEXT NOT NULL CHECK (json_valid(uses) AND json_type(uses) = 'object'),
  bridge_version INTEGER NOT NULL CHECK (bridge_version >= 1),
  -- ビューは取り込みの道を持たないので、いつも誰かが書く
  user_id INTEGER NOT NULL REFERENCES user (id),
  via TEXT NOT NULL CHECK (via IN ('screen', 'mcp')),
  client TEXT CHECK (client IS NULL OR via = 'mcp'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (view_id, version)
) STRICT;
