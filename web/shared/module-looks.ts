// モジュールの印の決まった一式(データモデル §2 の 16)。キーだけを持つ(色の値は画面のトークン・アイコンの絵は画面の部品)。
// 足すのは足すだけで済む。消すときは、そのキーを持つモジュールを先に直す(GET /api/modules の応答は文字のまま返す)
/** 線のアイコン(lucide の名前) */
export const MODULE_ICONS = [
  'book-open',
  'building-2',
  'utensils',
  'plane',
  'flame',
  'coffee',
  'shopping-bag',
  'music',
  'film',
  'gamepad-2',
  'dumbbell',
  'heart',
  'house',
  'car',
  'map-pin',
  'camera',
  'briefcase',
  'graduation-cap',
  'leaf',
  'shirt',
  'gift',
  'wrench',
  'users',
  'star',
] as const

/** 色(淡い地と濃い字の組の名前。値は画面のトークン。字は地に対して 4.5:1 以上 = 仕様/見た目.md) */
export const MODULE_COLORS = ['orange', 'blue', 'red', 'teal', 'purple', 'yellow', 'pink', 'brown'] as const

/** 下のタブに並べられる数(データモデル §2 の 17)。DB の CHECK(migrations/0003_home.sql の position BETWEEN 0 AND 4)と同じ値で、
 * 変えるには表の作り直しが要る(§2 の 2)。test/tabs.test.ts の TB4 が両方を 1 つの値で確かめる */
export const TAB_MODULES_MAX = 5
