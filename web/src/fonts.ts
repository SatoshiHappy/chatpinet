// 画面の字(M PLUS Rounded 1c。本文の 500 と太字の 800 だけ)。字の範囲ごとにファイルが分かれ、画面に出た字の分だけを読む。
// 範囲の一覧の CSS が大きい(約 130KB)ので、main.tsx が後から読み込む(最初の描画の CSS に入れない)
import '@fontsource/m-plus-rounded-1c/500.css'
import '@fontsource/m-plus-rounded-1c/800.css'
