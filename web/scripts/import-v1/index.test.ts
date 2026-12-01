// 取り込みファイルを書くスクリプト(index.mjs)の書く先の守り: git のリポジトリの外だと git が言い切ったときだけ書く。
// 子のプロセスで node に走らせ、終了の番号と、ファイルを書いたかを見る(値の変換と DO の取り込みは test/import-v1.test.ts)
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const script = join(dirname(fileURLToPath(import.meta.url)), 'index.mjs')
const T = '2026-08-30T00:00:00Z'
let base: string
let v1: string

/** node で走らせる(env は足す分だけ。npm から走らせたときの印は消す) */
function run(args: string[], env: Record<string, string> = {}, cwd?: string) {
  const { npm_lifecycle_event: _event, INIT_CWD: _init, ...rest } = process.env
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd, env: { ...rest, ...env } })
}

beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), 'chatpinet-import-v1-'))
  v1 = join(base, 'v1')
  mkdirSync(v1)
  const t = { created_at: T, updated_at: T }
  const files: Record<string, object[]> = {
    modules: [{ id: 1, name: 'books', label: '本', category: '', sort_order: 1, archived_at: null, ...t }],
    blocks: [{ id: 1, module: 'books', name: '基本', sort_order: 1, ...t }],
    fields: [],
    tags: [],
    records: [{ id: 1, module: 'books', owner: 'x', title: '本', body: '', tags: [], values: {}, notes: {}, version: 1, deleted_at: null, ...t }],
    saved_searches: [],
  }
  for (const [name, rows] of Object.entries(files)) writeFileSync(join(v1, `${name}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n'))
})
afterAll(() => rmSync(base, { recursive: true, force: true }))

describe('書く先の守り', () => {
  it('git のリポジトリの外なら書く(npm から走らせたときは、相対のパスを打ったフォルダーから読む)', () => {
    const out = join(base, 'out', 'main-2.json')
    mkdirSync(dirname(out))
    const r = run(['v1', 'out/main-2.json'], { npm_lifecycle_event: 'import:v1', INIT_CWD: base })
    expect(r.stderr).not.toContain('書かない')
    expect(r.status).toBe(0)
    expect(existsSync(out)).toBe(true)
  })

  it('git のリポジトリの中・.git の中・リンクの先がリポジトリの中・git が無いときは、書かずに止める(番号 2)', () => {
    const repo = join(base, 'repo')
    mkdirSync(repo)
    execFileSync('git', ['init', '-q', repo])
    mkdirSync(join(repo, 'sub'))
    const link = join(base, 'link.json')
    symlinkSync(join(repo, 'linked.json'), link)
    symlinkSync(join(repo, 'sub'), join(base, 'dirlink'))
    const cases: { out: string; env?: Record<string, string>; why: string }[] = [
      { out: join(repo, 'sub', 'main-2.json'), why: 'git のリポジトリの中' },
      { out: join(repo, '.git', 'main-2.json'), why: 'git のリポジトリの中' }, // .git の中は「ワークツリーの中でない」と答えるが、リポジトリの中
      { out: link, why: 'シンボリックリンク' }, // 先がまだ無いリンク
      { out: join(base, 'dirlink', 'via-link.json'), why: 'git のリポジトリの中' }, // フォルダーのリンクの先がリポジトリの中
      // git を探せない PATH(node は絶対のパスで走らせる)
      { out: join(base, 'no-git.json'), env: { PATH: join(base, 'empty-path') }, why: 'git を走らせられない' },
    ]
    for (const c of cases) {
      const r = run([v1, c.out], c.env)
      expect(r.status, c.out).toBe(2)
      expect(r.stderr, c.out).toContain(c.why)
    }
    for (const written of [join(repo, 'sub', 'main-2.json'), join(repo, '.git', 'main-2.json'), join(repo, 'linked.json'), join(repo, 'sub', 'via-link.json'), join(base, 'no-git.json')]) expect(existsSync(written), written).toBe(false)
  })
})
