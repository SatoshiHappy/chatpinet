// メモの Markdown(見た目.md の表 MD)。描いた要素を HTML の字にして確かめる(DOM を使わない)
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './markdown'

const html = (body: string) => renderToStaticMarkup(renderMarkdown(body))

describe('表 MD メモの Markdown', () => {
  it('MD1 見出し・段落・箇条書き・番号の箇条書き・引用・太字・斜体・コード・区切りの線・表を描く', () => {
    const out = html('# 見出し\n\n段落\n\n- a\n- b\n\n1. c\n\n> 引用\n\n**太** *斜* `code`\n\n---\n\n| a | b |\n|---|---|\n| 1 | 2 |')
    for (const tag of ['<h1>', '<p>段落</p>', '<ul>', '<ol>', '<blockquote>', '<strong>太</strong>', '<em>斜</em>', '<code>code</code>', '<hr/>', '<table>', '<td>2</td>']) expect(out).toContain(tag)
  })
  it('MD2 1 つの改行は改行のまま(段落にまとめない)', () => {
    expect(html('1 行目\n2 行目')).toBe('<p>1 行目<br/>\n2 行目</p>')
  })
  it('MD3 リンク・URL の字(http・https・mailto)はリンクで、別のタブで開く。脚注は本文の中の行き先(その場で動く)', () => {
    const note = html('本文[^1]\n\n[^1]: 注')
    expect(note).toMatch(/<a href="#user-content-fn-1" id="user-content-fnref-1">1<\/a>/)
    expect(note).toMatch(/<a href="#user-content-fnref-1">↩<\/a>/)
    const out = html('[公式](https://example.com) http://a.example [m](mailto:a@example.com)')
    expect(out).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">公式</a>')
    expect(out).toContain('<a href="http://a.example" target="_blank" rel="noopener noreferrer">http://a.example</a>')
    expect(out).toContain('<a href="mailto:a@example.com" target="_blank" rel="noopener noreferrer">m</a>')
  })
  it('MD4 それ以外の URL(javascript:・data: など)はリンクにせず字のまま', () => {
    const out = html('[js](javascript:alert(1)) [d](data:text/html,x) [v](vbscript:x)')
    expect(out).not.toContain('<a')
    expect(out).toBe('<p><span>js</span> <span>d</span> <span>v</span></p>')
  })
  it('MD5 HTML のタグは描かず、字のまま出す', () => {
    const out = html('<b>太字</b> <img src=x onerror=alert(1)>\n\n<script>alert(1)</script>')
    expect(out).not.toMatch(/<(b|img|script)[\s>]/)
    expect(out).toContain('&lt;b&gt;太字&lt;/b&gt;')
    expect(out).toContain('&lt;script&gt;')
  })
  it('MD6 画像は読み込まず、代わりの字のリンクにする(許さない URL は字だけ)', () => {
    expect(html('![外観](https://img.example/a.png)')).toBe('<p><a href="https://img.example/a.png" target="_blank" rel="noopener noreferrer">画像: 外観</a></p>')
    expect(html('![](javascript:x)')).toBe('<p><span>画像</span></p>')
  })
})
