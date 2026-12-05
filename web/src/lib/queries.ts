// 画面の読み(TanStack Query)。鍵は契約の鍵と値
import { useQuery } from '@tanstack/react-query'
import type { Body } from '../../shared/contracts'
import { api } from './api'

export const useMe = () => useQuery({ queryKey: ['GET /api/me'], queryFn: () => api('GET /api/me') })
export const useUsers = () => useQuery({ queryKey: ['GET /api/users'], queryFn: () => api('GET /api/users') })
export const useModules = () => useQuery({ queryKey: ['GET /api/modules'], queryFn: () => api('GET /api/modules') })
/** 1 つのモジュールの定義(一覧の読みから引く。定義を読めなければ data は undefined のまま isError) */
export const useModule = (moduleId: number | undefined) => {
  const q = useModules()
  return { ...q, module: moduleId === undefined ? undefined : q.data?.modules.find((m) => m.id === moduleId) }
}
export const useRecords = (moduleId: number) =>
  useQuery({ queryKey: ['GET /api/modules/:moduleId/records', moduleId], queryFn: () => api('GET /api/modules/:moduleId/records', { params: { moduleId } }) })
export const useRecord = (recordId: number) => useQuery({ queryKey: ['GET /api/records/:recordId', recordId], queryFn: () => api('GET /api/records/:recordId', { params: { recordId } }) })
export const useSearch = (q: string, moduleId: number | null) =>
  useQuery({
    queryKey: ['GET /api/search', q, moduleId],
    queryFn: () => api('GET /api/search', { query: moduleId === null ? { q } : { q, moduleId: String(moduleId) } }),
    enabled: q.trim() !== '',
  })
export const useSavedSearches = () => useQuery({ queryKey: ['GET /api/saved-searches'], queryFn: () => api('GET /api/saved-searches') })
type QueryBody = Body<'POST /api/records/query'>
/** 条件で探す(鍵の頭は契約の鍵 = レコードを書いた後の読み直しの refreshAfterWrite がまとめて無効にする)。enabled = false の間は探さない */
export const useQueryRecords = (body: QueryBody | undefined) =>
  useQuery({ queryKey: ['POST /api/records/query', body], queryFn: () => api('POST /api/records/query', { body: body as QueryBody }), enabled: body !== undefined })
