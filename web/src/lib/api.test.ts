import { describe, expect, it } from 'vitest'
import { mayReload, reloadAllowed } from './api'

describe('reloadAllowed(続けて読み込み直さない)', () => {
  it('前の読み込み直しから 1 分未満は読み込み直さない。ちょうど 1 分からはよい', () => {
    expect(reloadAllowed(0, 1_000_000)).toBe(true)
    expect(reloadAllowed(1_000_000, 1_059_999)).toBe(false)
    expect(reloadAllowed(1_000_000, 1_060_000)).toBe(true)
  })
})

describe('mayReload', () => {
  const memory = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
  }
  it('1 回目は読み込み直し、1 分以内の 2 回目はしない', () => {
    const s = memory()
    expect(mayReload(s, 1_000_000)).toBe(true)
    expect(mayReload(s, 1_030_000)).toBe(false)
    expect(mayReload(s, 1_060_000)).toBe(true)
  })
  it('ストレージが投げる(Safari でサイトのデータを止めている)ときは読み込み直さない', () => {
    const broken = { getItem: () => { throw new Error('SecurityError') }, setItem: () => { throw new Error('SecurityError') } }
    expect(mayReload(broken, 1_000_000)).toBe(false)
  })
})
