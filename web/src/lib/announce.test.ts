import { describe, expect, it } from 'vitest'
import { nextAnnouncement } from './announce'

describe('nextAnnouncement', () => {
  it('違う文はそのまま・前と同じ文は末尾を変えて、続けても読まれるようにする', () => {
    expect(nextAnnouncement('', 'a')).toBe('a')
    expect(nextAnnouncement('a', 'a')).toBe('a ')
    expect(nextAnnouncement('a ', 'a')).toBe('a')
  })
})
