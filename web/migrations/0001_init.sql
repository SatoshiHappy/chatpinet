-- 正本: docs/設計/データモデル.md §1・§2。制約は後から足せない(テーブルの作り直しになる)ので、ここで全部入れる(規則 2)。
-- 検索用の record_search はここで作らない: record から作り直せる派生の物なので、DO が起きるときにコードが作り、正規化の版が変われば作り直す
-- (worker/db/search.ts。書き出しにも入らない = 規則 13)。field.type に CHECK を付けないのは、型を足すだけで足せるようにするため(規則 6)。
-- 型の検査はコードの型の表(shared/field-types.ts)が守る(規則 7)。

CREATE TABLE user (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND email <> ''),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE module (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE CHECK (name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9_]*'),
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE block (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id INTEGER NOT NULL REFERENCES module (id),
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (module_id, name),
  -- field の (block_id, module_id) の複合の外部キーの先
  UNIQUE (id, module_id)
) STRICT;

CREATE TABLE field (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id INTEGER NOT NULL REFERENCES module (id),
  block_id INTEGER,
  name TEXT NOT NULL CHECK (name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9_]*' AND name NOT IN ('id', 'title', 'body', 'tags', 'created_at', 'updated_at')),
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  config TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config) AND json_type(config) = 'object'),
  sort_order INTEGER NOT NULL DEFAULT 0,
  list_order INTEGER,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (module_id, name),
  FOREIGN KEY (block_id, module_id) REFERENCES block (id, module_id)
) STRICT;

CREATE TABLE field_option (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  field_id INTEGER NOT NULL REFERENCES field (id),
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (field_id, label)
) STRICT;

CREATE TABLE record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id INTEGER NOT NULL REFERENCES module (id),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  vals TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(vals) AND json_type(vals) = 'object'),
  notes TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(notes) AND json_type(notes) = 'object'),
  version INTEGER NOT NULL CHECK (version >= 1),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX record_module ON record (module_id, updated_at);

CREATE TABLE tag (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE CHECK (name <> '' AND name = trim(name) AND instr(name, ',') = 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE record_tag (
  record_id INTEGER NOT NULL REFERENCES record (id),
  tag_id INTEGER NOT NULL REFERENCES tag (id),
  PRIMARY KEY (record_id, tag_id)
) STRICT;
CREATE INDEX record_tag_tag ON record_tag (tag_id);

CREATE TABLE record_ref (
  record_id INTEGER NOT NULL REFERENCES record (id),
  field_id INTEGER NOT NULL REFERENCES field (id),
  target_record_id INTEGER NOT NULL REFERENCES record (id),
  PRIMARY KEY (record_id, field_id, target_record_id)
) STRICT;
CREATE INDEX record_ref_target ON record_ref (target_record_id);

CREATE TABLE record_revision (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id INTEGER NOT NULL REFERENCES record (id),
  version INTEGER NOT NULL CHECK (version >= 1),
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'restore', 'import')),
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot) AND json_type(snapshot) = 'object'),
  user_id INTEGER REFERENCES user (id),
  via TEXT NOT NULL CHECK (via IN ('screen', 'mcp', 'import')),
  client TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (record_id, version),
  -- 画面と AI の書き込みは誰がしたかを持つ(取り込みだけ人が無い)
  CHECK ((via = 'import') = (user_id IS NULL)),
  CHECK (client IS NULL OR via = 'mcp')
) STRICT;

CREATE TABLE saved_search (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES user (id),
  name TEXT NOT NULL CHECK (name <> ''),
  module_id INTEGER REFERENCES module (id),
  condition TEXT NOT NULL CHECK (json_valid(condition) AND json_type(condition) = 'object'),
  sort_field TEXT,
  sort_direction TEXT NOT NULL DEFAULT 'desc' CHECK (sort_direction IN ('asc', 'desc')),
  show_on_home INTEGER NOT NULL DEFAULT 0 CHECK (show_on_home IN (0, 1)),
  home_count INTEGER NOT NULL DEFAULT 5 CHECK (home_count >= 1),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, name)
) STRICT;

CREATE TABLE user_hidden_module (
  user_id INTEGER NOT NULL REFERENCES user (id),
  module_id INTEGER NOT NULL REFERENCES module (id),
  PRIMARY KEY (user_id, module_id)
) STRICT;
