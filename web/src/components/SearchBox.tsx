import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'

/** 全文検索のボックス(moduleId があればそのモジュールに絞る)。children = 横に並べるもの(一覧の絞り込みのボタン) */
export function SearchBox({ moduleId, children }: { moduleId?: number; children?: ReactNode }) {
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  return (
    // children はフォームの外に置く(絞り込みのモーダルは自分のフォームを持つ。フォームの入れ子は外のフォームを送ってしまう)
    <search className="search-row">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim() === '') return
          const params = new URLSearchParams({ q })
          if (moduleId !== undefined) params.set('moduleId', String(moduleId))
          void navigate(`/search?${params}`)
        }}
      >
        <label htmlFor="q" className="visually-hidden">
          検索
        </label>
        <input id="q" name="q" type="search" placeholder="検索" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button type="submit" data-variant="primary">
          検索
        </button>
      </form>
      {children}
    </search>
  )
}
