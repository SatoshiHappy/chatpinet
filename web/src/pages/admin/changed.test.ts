import { describe, expect, it } from 'vitest'
import { changed } from './changed'

describe('changed', () => {
  it('変えたキーだけを返す(null への変更を含む)', () => {
    expect(changed({ a: 'x', b: 1, c: null as number | null }, { a: 'x', b: 2, c: null })).toEqual({ b: 2 })
    expect(changed({ a: 'x', c: 3 as number | null }, { a: 'y', c: null })).toEqual({ a: 'y', c: null })
  })
  it('何も変えなければ空', () => {
    expect(changed({ a: 'x' }, { a: 'x' })).toEqual({})
  })
})
