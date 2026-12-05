/// <reference types="vite/client" />
// 文の検査: 層(worker/db/)に置いた全部の定数の文を、移行を当てた DO にコンパイルさせ、表・列の名前と値の数の誤りを落とす
import { describe, expect, it } from 'vitest'
import { allStatements } from '../worker/db/run'
import { explainError, queryPlan } from './db'

// 層のファイルを全部読み込む(文はモジュールを読み込んだ時に登録される)
const modules = import.meta.glob('../worker/db/**/*.ts', { eager: true })

describe('文の検査', () => {
  it('検査が効く: 表・列の名前の誤りと値の数の誤りを落とす', async () => {
    expect(await explainError('SELECT nope FROM module')).toContain('no such column')
    expect(await explainError('SELECT id FROM nope')).toContain('no such table')
    expect(await explainError('UPDATE record SET title = ? WHERE id = ?')).toBeNull()
  })

  it('層の全部の文が移行を当てた DO でコンパイルできる(検索用の表を含む)', async () => {
    expect(Object.keys(modules).length).toBeGreaterThan(5)
    const statements = allStatements()
    expect(statements.length).toBeGreaterThan(15)
    const failures: { sql: string; error: string }[] = []
    for (const sql of statements) {
      const error = await explainError(sql)
      if (error) failures.push({ sql, error })
    }
    expect(failures).toEqual([])
  })

  it('レコードを読む条件で探すの文は、モジュールを渡せばそのモジュールの行だけを索引で読む(ほかのモジュールの行数で遅くならない = 基盤 §12)', async () => {
    const scoped = allStatements().filter((s) => /FROM record r\b/.test(s) && /\?1/.test(s))
    expect(scoped.length).toBeGreaterThan(5)
    const scans: { sql: string; plan: string }[] = []
    for (const sql of scoped) {
      const plan = await queryPlan(sql, 1)
      if (/SCAN r\b/.test(plan)) scans.push({ sql: sql.slice(0, 80), plan })
    }
    expect(scans).toEqual([])
  })

  it('API の文に PRAGMA defer_foreign_keys を書かない(外部キーの違反が残ったまま確定すると DO が黙って戻す = 基盤 §3)', () => {
    expect(allStatements().filter((s) => /defer_foreign_keys/i.test(s))).toEqual([])
  })
})
