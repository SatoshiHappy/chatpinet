// レコードの画面の戻る(‹)の行き先(見た目.md の「画面: 一覧とレコード」)
import { describe, expect, it } from 'vitest'
import { backOf } from './back'

describe('backOf', () => {
  it('アプリの中のパス(絞り込みの URL を含む)を受ける', () => {
    expect(backOf({ back: '/m/3?f=abc' })).toEqual({ back: '/m/3?f=abc' })
    expect(backOf({ back: '/' })).toEqual({ back: '/' })
  })
  it('中に持つ戻る先も読む(のぞき見で開いたレコード → 元のレコード → 元の一覧)。読めない中身は捨てて外側を残す', () => {
    expect(backOf({ back: '/r/1', state: { back: '/m/3?ss=5' } })).toEqual({ back: '/r/1', state: { back: '/m/3?ss=5' } })
    expect(backOf({ back: '/r/1', state: { back: '//example.com/' } })).toEqual({ back: '/r/1' })
  })
  it('深さは 20 まで(超えた古い分は捨てる)', () => {
    let state: unknown = { back: '/m/3' }
    for (let i = 0; i < 30; i++) state = { back: `/r/${i}`, state }
    let depth = 0
    for (let s = backOf(state); s !== undefined; s = s.state) depth++
    expect(depth).toBe(20)
  })
  it('state が無い・形が違う・アプリの外を指すものは受けない(呼び手の既定 = モジュールの一覧)', () => {
    expect(backOf(null)).toBeUndefined()
    expect(backOf(undefined)).toBeUndefined()
    expect(backOf({})).toBeUndefined()
    expect(backOf({ back: 3 })).toBeUndefined()
    expect(backOf({ back: 'https://example.com/' })).toBeUndefined()
    expect(backOf({ back: '//example.com/' })).toBeUndefined()
    expect(backOf({ back: '/\\example.com' })).toBeUndefined()
    expect(backOf({ back: '/\t/example.com' })).toBeUndefined()
    expect(backOf({ back: '/\n/example.com' })).toBeUndefined()
  })
})
