import { useState } from 'react'
import { useNavigate } from 'react-router'

/** 全文検索のボックス(moduleId があればそのモジュールに絞る) */
export function SearchBox({ moduleId }: { moduleId?: number }) {
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  return (
    <search>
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
        <button type="submit">検索</button>
      </form>
    </search>
  )
}
