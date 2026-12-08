// AI のビューの見た目(基盤 §13): 枠の HTML の頭に、画面のトークン(shared/theme.css = アプリの画面と同じもの)と部品の CSS(shared/view-kit.css)を置く。
// トークンはビルドの時点で決まる(ライト固定)ので、枠の応答に入れて返す(親との往復を待たずに描ける・値のコピーを持たない)
import { MODULE_COLORS } from '../module-looks'
import themeCss from '../theme.css?raw'
import kitCss from '../view-kit.css?raw'

/** バッジ・タイル・積み上げの棒の色(data-color)。view-kit.css に同じ並びの規則がある(src/view-kit.test.ts が確かめる) */
export const VIEW_KIT_COLORS = ['green', ...MODULE_COLORS, 'unset'] as const

/** 前置きの後に置くトークンと部品の CSS(ビューの <style> が後から上書きできる) */
export const FRAME_KIT = `<style>${themeCss}\n${kitCss}</style>`
