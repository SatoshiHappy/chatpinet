-- 一覧の行の要点の形(work/2026120801_実行時のビュー。2026-12-09)
-- 選択肢の色: モジュールの色の一式と gray のキー(shared/module-looks.ts の OPTION_COLORS)。null = モジュールの色(今の見た目)。
-- 一式は足していくので DB の CHECK にはせず、書く API の契約が守る(module.color と同じ向き)
ALTER TABLE field_option ADD COLUMN color TEXT CHECK (color IS NULL OR color <> '');

-- 行の形(要点の形): 行の 2 段目と 3 段目に出す項目の組み立て。null = 既定(list_order から作る今の行)。
-- JSON = { "lines": [[項目…], [項目…]] }、項目 = { "field": id } か { "range": [下限の id, 上限の id] }。id がそのモジュールの有効なフィールドか・形は書く API の契約が守る(saved_search.condition と同じ向き)
ALTER TABLE module ADD COLUMN row_layout TEXT CHECK (row_layout IS NULL OR (json_valid(row_layout) AND json_type(row_layout) = 'object'));

-- フィールドの見せ方(データモデル §2 の 8 = 変えられる見せ方は field の列)。unit = 数に添える単位・short_label = バッジの中に出す短い名前。null = 無い(short_label は label を使う)
ALTER TABLE field ADD COLUMN unit TEXT CHECK (unit IS NULL OR unit <> '');
ALTER TABLE field ADD COLUMN short_label TEXT CHECK (short_label IS NULL OR short_label <> '');
