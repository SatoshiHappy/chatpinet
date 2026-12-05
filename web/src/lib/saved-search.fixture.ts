// 画面の単体テストの保存条件(既定 = モジュール 3・空の and・直した日の新しい順・ホームに 5 件。違う所だけ over で渡す)
import type { SavedSearch } from './saved-search'

export const savedSearch = (over: Partial<SavedSearch> = {}): SavedSearch => ({
  id: 7,
  name: '名前',
  moduleId: 3,
  condition: { op: 'and', children: [] },
  sortField: null,
  sortDirection: 'desc',
  showOnHome: true,
  homeCount: 5,
  sortOrder: 0,
  ...over,
})
