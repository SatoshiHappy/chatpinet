// 画面の読み(TanStack Query)。鍵は契約の鍵と値
import { useQuery } from '@tanstack/react-query'
import type { Body } from '../../shared/contracts'
import { api } from './api'

export const useMe = () => useQuery({ queryKey: ['GET /api/me'], queryFn: () => api('GET /api/me') })
/** 全員の行(非表示・画面下部のメニュー)。書いた後に読み直す・手元に書く鍵 */
export const USERS_KEY = ['GET /api/users']
export const useUsers = () => useQuery({ queryKey: USERS_KEY, queryFn: () => api('GET /api/users') })
export const useModules = () => useQuery({ queryKey: ['GET /api/modules'], queryFn: () => api('GET /api/modules') })
/** 1 つのモジュールの定義(一覧の読みから引く。定義を読めなければ data は undefined のまま isError) */
export const useModule = (moduleId: number | undefined) => {
  const q = useModules()
  return { ...q, module: moduleId === undefined ? undefined : q.data?.modules.find((m) => m.id === moduleId) }
}
/** enabled = false の間は読まない(保存条件を当てた一覧では使わない) */
export const useRecords = (moduleId: number, enabled = true) =>
  useQuery({ queryKey: ['GET /api/modules/:moduleId/records', moduleId], queryFn: () => api('GET /api/modules/:moduleId/records', { params: { moduleId } }), enabled })
export const useRecord = (recordId: number) => useQuery({ queryKey: ['GET /api/records/:recordId', recordId], queryFn: () => api('GET /api/records/:recordId', { params: { recordId } }) })
export const useSearch = (q: string, moduleId: number | null) =>
  useQuery({
    queryKey: ['GET /api/search', q, moduleId],
    queryFn: () => api('GET /api/search', { query: moduleId === null ? { q } : { q, moduleId: String(moduleId) } }),
    enabled: q.trim() !== '',
  })
/** ビューの一覧(全部のモジュールの分。廃止を含む = 画面が選ぶ)。ビューの画面が開き直すときに読み直す鍵 */
export const VIEWS_KEY = ['GET /api/views']
export const useViews = () => useQuery({ queryKey: VIEWS_KEY, queryFn: () => api('GET /api/views') })
/** タグの一覧(絞り込みのタグの条件の候補)。enabled = false の間は読まない */
export const useTags = (enabled = true) => useQuery({ queryKey: ['GET /api/tags'], queryFn: () => api('GET /api/tags'), enabled })
export const useSavedSearches = (enabled = true) => useQuery({ queryKey: ['GET /api/saved-searches'], queryFn: () => api('GET /api/saved-searches'), enabled })
type QueryBody = Body<'POST /api/records/query'>
/** 条件で探す(鍵の頭は契約の鍵 = レコードを書いた後の読み直しの refreshAfterWrite がまとめて無効にする)。enabled = false の間は探さない */
export const useQueryRecords = (body: QueryBody | undefined) =>
  useQuery({ queryKey: ['POST /api/records/query', body], queryFn: () => api('POST /api/records/query', { body: body as QueryBody }), enabled: body !== undefined })
/**
 * 自分の行(非表示・画面下部のメニュー)。me と users を読み終えるまでは pending。
 * reading = 読み直しの間(古い一覧を読み終えた形で見せない所 = メニューが使う)
 */
export function useMyUser() {
  const me = useMe()
  const users = useUsers()
  const user = me.data && users.data ? users.data.users.find((u) => u.id === me.data.id) : undefined
  return {
    isPending: me.isPending || users.isPending,
    isError: me.isError || users.isError,
    reading: me.isFetching || users.isFetching,
    hiddenIds: user?.hiddenModuleIds ?? [],
    tabIds: user?.tabModuleIds ?? [],
  }
}
