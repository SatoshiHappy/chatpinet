// 画面の読み(TanStack Query)。鍵は契約の鍵と値
import { useQuery } from '@tanstack/react-query'
import { api } from './api'

export const useMe = () => useQuery({ queryKey: ['GET /api/me'], queryFn: () => api('GET /api/me') })
export const useModules = () => useQuery({ queryKey: ['GET /api/modules'], queryFn: () => api('GET /api/modules') })
export const useRecords = (moduleId: number) =>
  useQuery({ queryKey: ['GET /api/modules/:moduleId/records', moduleId], queryFn: () => api('GET /api/modules/:moduleId/records', { params: { moduleId } }) })
export const useRecord = (recordId: number) => useQuery({ queryKey: ['GET /api/records/:recordId', recordId], queryFn: () => api('GET /api/records/:recordId', { params: { recordId } }) })
export const useSearch = (q: string, moduleId: number | null) =>
  useQuery({
    queryKey: ['GET /api/search', q, moduleId],
    queryFn: () => api('GET /api/search', { query: moduleId === null ? { q } : { q, moduleId: String(moduleId) } }),
    enabled: q.trim() !== '',
  })
