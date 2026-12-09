// モジュールのマークの決まった一式(データモデル §2 の 16)。キーだけを持つ(色の値は画面のトークン・アイコンの絵は画面の部品)。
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

/** 画面下部のメニューに並べられる数(データモデル §2 の 17)。守るのは書く API の契約だけ(DB は持たない) */
export const TAB_MODULES_MAX = 4

/** 選択肢の色(行のバッジ。データモデル §2.24): モジュールの色と、目立たせない灰色。null = モジュールの色 */
export const OPTION_COLORS = [...MODULE_COLORS, 'gray'] as const
