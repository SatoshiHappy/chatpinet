import { describe, expect, it } from 'vitest'
import { reloadAllowed } from './api'

describe('reloadAllowed(続けて読み込み直さない)', () => {
  it('前の読み込み直しから 1 分未満は読み込み直さない。ちょうど 1 分からはよい', () => {
    expect(reloadAllowed(0, 1_000_000)).toBe(true)
    expect(reloadAllowed(1_000_000, 1_059_999)).toBe(false)
    expect(reloadAllowed(1_000_000, 1_060_000)).toBe(true)
  })
})
