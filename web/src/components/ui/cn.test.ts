// cn が styles.css の独自の名前を正しい種類として扱うか(字の大きさを字の色とみなして消した誤りを止める)
import { describe, expect, it } from 'vitest'
import { cn } from './cn'

describe('cn', () => {
  it('字の大きさと字の色を両方残す', () => {
    expect(cn('text-body text-primary-foreground')).toBe('text-body text-primary-foreground')
    expect(cn('text-label text-primary')).toBe('text-label text-primary')
  })
  it('同じ種類は後ろが勝つ', () => {
    expect(cn('text-body text-note')).toBe('text-note')
    expect(cn('shadow-puffy shadow-puffy-primary')).toBe('shadow-puffy-primary')
    expect(cn('rounded-control rounded-surface')).toBe('rounded-surface')
  })
})
