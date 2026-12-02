// 部品の class をまとめる cn。後ろの class が前の同じ種類の class に勝つ(tailwind-merge と同じ)。
// styles.css の @theme で足した名前(字の大きさ・影・角)を知らせる。知らせないと text-body を字の色とみなし、後ろの text-primary に負けて消す
import { createCn } from 'cn/config'

export const cn = createCn({
  extend: {
    classGroups: {
      'font-size': [{ text: ['title', 'head', 'body', 'label', 'note'] }],
      shadow: [{ shadow: ['puffy', 'puffy-primary'] }],
      rounded: [{ rounded: ['surface', 'control'] }],
    },
  },
})
