// cn が styles.css の @theme の独自の名前を全部知っているか(字の大きさを字の色とみなして消した誤りを止める)
import { describe, expect, it } from 'vitest'
import css from '../../styles.css?raw'
import { cn } from './cn'

const names = (ns: string) => [...css.matchAll(new RegExp(`--${ns}-([a-z-]+):`, 'g'))].map((m) => m[1]).filter((n) => n !== 'full')

describe('cn が styles.css の名前を知っている', () => {
  it.each(names('text'))('text-%s は字の大きさ(字の色と両方残り、既定の大きさには勝つ)', (n) => {
    expect(cn(`text-${n} text-primary`)).toBe(`text-${n} text-primary`)
    expect(cn(`text-xs text-${n}`)).toBe(`text-${n}`)
  })
  it.each(names('shadow'))('shadow-%s は影', (n) => {
    expect(cn(`shadow-none shadow-${n}`)).toBe(`shadow-${n}`)
  })
  it.each(names('radius'))('rounded-%s は角(片側の角もまとまる)', (n) => {
    expect(cn(`rounded-none rounded-${n}`)).toBe(`rounded-${n}`)
    expect(cn(`rounded-t-none rounded-t-${n}`)).toBe(`rounded-t-${n}`)
  })
})
