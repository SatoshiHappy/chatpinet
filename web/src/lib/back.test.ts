// レコードの画面の戻る(‹)の行き先(見た目.md の「画面: 一覧とレコード」)
import { describe, expect, it } from 'vitest'
import { backOf } from './back'

describe('backOf', () => {
  it('アプリの中のパス(絞り込みの URL を含む)を受ける', () => {
    expect(backOf({ back: '/m/3?f=abc' })).toEqual({ back: '/m/3?f=abc' })
    expect(backOf({ back: '/' })).toEqual({ back: '/' })
  })
  it('state が無い・形が違う・アプリの外を指すものは受けない(呼び手の既定 = モジュールの一覧)', () => {
    expect(backOf(null)).toBeUndefined()
    expect(backOf(undefined)).toBeUndefined()
    expect(backOf({})).toBeUndefined()
    expect(backOf({ back: 3 })).toBeUndefined()
    expect(backOf({ back: 'https://example.com/' })).toBeUndefined()
    expect(backOf({ back: '//example.com/' })).toBeUndefined()
  })
})
