-- ホームの共通の段(データモデル §2 の 16・17・テーブル TB)。2026-12-04
-- モジュールのマーク: 決まった一式のキー(shared/module-looks.ts)。null = 選んでいない(灰色の丸に頭文字)。
-- 一式は足していくので DB の CHECK にはせず、書く API の契約が守る(§2 の 7 と同じ向き)
ALTER TABLE module ADD COLUMN icon TEXT CHECK (icon IS NULL OR icon <> '');
ALTER TABLE module ADD COLUMN color TEXT CHECK (color IS NULL OR color <> '');

-- 画面下部のメニュー: ユーザーごとに並べて持つ。書くときは一覧で置き換える(行を消す = §2 の 3)。
-- 上限の数(5)は画面の決まりなので DB に置かず、書く API の契約(shared/module-looks.ts の TAB_MODULES_MAX)だけが守る
CREATE TABLE user_tab_module (
  user_id INTEGER NOT NULL REFERENCES user (id),
  module_id INTEGER NOT NULL REFERENCES module (id),
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (user_id, module_id),
  UNIQUE (user_id, position)
) STRICT;
