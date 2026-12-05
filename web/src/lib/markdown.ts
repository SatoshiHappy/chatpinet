// メモ(本文)の Markdown(見た目.md の表 MD)。React の要素だけで描き、HTML の文字列を DOM に入れない(dangerouslySetInnerHTML は lint が止める)。
// HTML のタグは描かずに字のまま(react-markdown は生の HTML を字として出す = MD5)。1 つの改行は改行のまま(remark-breaks = MD2)。表・URL の字は GFM(remark-gfm)
import { createElement, type ComponentProps, type ReactNode } from 'react'
import Markdown, { type Components, type Options } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'

/** リンクにしてよい URL(MD3)。ほか(javascript:・data: など)はリンクにしない(MD4) */
const SAFE = /^(https?:|mailto:)/i

/** react-markdown が href・src を渡す前の変換。許さない URL は空にする(下の a・img が字のまま出す) */
export const safeUrl = (url: string) => (SAFE.test(url.trim()) ? url.trim() : '')

const components: Components = {
  // 許した URL だけリンク(別のタブで開く)。空なら字のまま
  a: ({ href, children }: ComponentProps<'a'>) => (href ? createElement('a', { href, target: '_blank', rel: 'noopener noreferrer' }, children) : createElement('span', null, children)),
  // 画像は読み込まない: 代わりの字(alt か URL)のリンクにする(MD6)
  img: ({ src, alt }: ComponentProps<'img'>) => {
    const text = alt !== undefined && alt !== '' ? `画像: ${alt}` : '画像'
    return typeof src === 'string' && src !== '' ? createElement('a', { href: src, target: '_blank', rel: 'noopener noreferrer' }, text) : createElement('span', null, text)
  },
}

const options: Options = { remarkPlugins: [remarkGfm, remarkBreaks], urlTransform: safeUrl, components }

/** 本文を React の要素にする */
export const renderMarkdown = (body: string): ReactNode => createElement(Markdown, options, body)
