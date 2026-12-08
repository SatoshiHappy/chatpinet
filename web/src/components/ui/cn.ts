// 部品の class をまとめる cn。後ろの class が前の同じ種類の class に勝つ(tailwind-merge と同じ)。外から class を受けて合わせる部品が使う。
// styles.css の @theme で足した名前(字の大きさ・影・角)をテーマとして知らせる。知らせないと text-body を字の色とみなし、後ろの text-primary に負けて消す。
// 名前を足したら cn.test.ts が styles.css と突き合わせて落ちる
import { createCn } from 'cn/config'

export const cn = createCn({
  extend: {
    theme: {
      text: ['title', 'head', 'body', 'label', 'note'],
      shadow: ['puffy', 'puffy-primary', 'card', 'tabs'],
      radius: ['surface', 'control', 'field', 'avatar', 'tile'],
    },
  },
})
