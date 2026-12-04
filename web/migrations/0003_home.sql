-- ホームの共通の段(データモデル §2 の 16・17・テーブル TB)。2026-12-04
-- モジュールの印: 決まった一式のキー(shared/module-looks.ts)。null = 選んでいない(灰色の丸に頭文字)。
-- 一式は足していくので DB の CHECK にはせず、書く API の契約が守る(§2 の 7 と同じ向き)
ALTER TABLE module ADD COLUMN icon TEXT CHECK (icon IS NULL OR icon <> '');
ALTER TABLE module ADD COLUMN color TEXT CHECK (color IS NULL OR color <> '');

-- 下のタブ: ユーザーごとに最大 5 つを並べて持つ。書くときは一覧で置き換える(行を消す = §2 の 3)
CREATE TABLE user_tab_module (
  user_id INTEGER NOT NULL REFERENCES user (id),
  module_id INTEGER NOT NULL REFERENCES module (id),
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 4),
  PRIMARY KEY (user_id, module_id),
  UNIQUE (user_id, position)
) STRICT;
