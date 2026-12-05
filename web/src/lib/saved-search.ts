// 保存条件から条件で探すの体と、保存条件を当てた一覧の URL を作る(ホームのウィジェットと一覧で同じものを使う)
import type { Body, Res } from '../../shared/contracts'

export type SavedSearch = Res<'GET /api/saved-searches'>['savedSearches'][number]

/** 保存条件の条件・並びで探す体(limit を省くと API の既定 = 50 件)。横断(moduleId = null)は moduleId を、並びの既定は sortField を省く */
export function queryOf(saved: Pick<SavedSearch, 'moduleId' | 'condition' | 'sortField' | 'sortDirection'>, limit?: number): Body<'POST /api/records/query'> {
  return {
    ...(saved.moduleId === null ? {} : { moduleId: saved.moduleId }),
    condition: saved.condition,
    ...(saved.sortField === null ? {} : { sortField: saved.sortField }),
    sortDirection: saved.sortDirection,
    ...(limit === undefined ? {} : { limit }),
  }
}

/** 一覧の URL(モジュールの一覧か、横断の一覧 /all) */
export const listPath = (moduleId: number | null) => (moduleId === null ? '/all' : `/m/${moduleId}`)

/** 保存条件を当てた一覧。?ss= に保存条件の id */
export const savedListPath = (saved: Pick<SavedSearch, 'id' | 'moduleId'>) => `${listPath(saved.moduleId)}?ss=${saved.id}`
