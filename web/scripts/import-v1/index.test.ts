// 取り込みファイルを書くスクリプト(index.mjs)を子のプロセスの node で走らせ、終了の番号と書いたファイルを見る
// (値の変換と DO の取り込みは test/import-v1.test.ts)
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const script = join(dirname(fileURLToPath(import.meta.url)), 'index.mjs')
const T = '2026-08-30T00:00:00Z'
const t = { created_at: T, updated_at: T }
let base: string

/** node で走らせる(env は足す分だけ。npm から走らせたときの環境変数と IMPORT_DIR は消してから足す) */
function run(args: string[], env: Record<string, string>) {
  const { npm_lifecycle_event: _event, INIT_CWD: _init, IMPORT_DIR: _dir, ...rest } = process.env
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...rest, ...env } })
}

/** v1 の書き出しの小さな見本をフォルダーに置く */
function writeV1(dir: string, title: string, savedSearches: object[] = []) {
  mkdirSync(dir, { recursive: true })
  const files: Record<string, object[]> = {
    modules: [{ id: 1, name: 'books', label: '本', category: '', sort_order: 1, archived_at: null, ...t }],
    blocks: [{ id: 1, module: 'books', name: '基本', sort_order: 1, ...t }],
    fields: [],
    tags: [],
    records: [{ id: 1, module: 'books', owner: 'x', title, body: '', tags: [], values: {}, notes: {}, version: 1, deleted_at: null, ...t }],
    saved_searches: savedSearches,
  }
  for (const [name, rows] of Object.entries(files)) writeFileSync(join(dir, `${name}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n'))
}

beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), 'chatpinet-import-v1-'))
  writeV1(join(base, 'v1'), '本')
  writeV1(join(base, 'v1-bad'), ' 前後の空白 ')
  writeV1(join(base, 'v1-saved'), '本', [
    { id: 1, owner: 'x', name: '全部', module: 'books', condition: { op: 'and', children: [] }, sort_field: 'updated_at', sort_direction: 'desc', show_on_home: true, home_count: 5, sort_order: 0, ...t },
  ])
})
afterAll(() => rmSync(base, { recursive: true, force: true }))

describe('import:v1 のスクリプト', () => {
  it('決まった置き場(IMPORT_DIR)に <DO の名前>.json を持ち主だけが読める形で書く。npm から走らせたときは相対のパスを打ったフォルダーから読む', () => {
    const outDir = join(base, 'out')
    const r = run(['v1', 'main-2'], { npm_lifecycle_event: 'import:v1', INIT_CWD: base, IMPORT_DIR: outDir })
    expect(r.status, r.stderr).toBe(0)
    const out = join(outDir, 'main-2.json')
    expect((JSON.parse(readFileSync(out, 'utf8')) as { head: { source: string } }).head.source).toBe('v1')
    expect(statSync(out).mode & 0o777).toBe(0o600)
    expect(statSync(outDir).mode & 0o777).toBe(0o700)
  })

  it('IMPORT_DIR が無い・空なら ~/backups/chatpinet/imports に書く。前からあるファイルは持ち主だけが読めるファイルに置き換え、前からある置き場の権限は変えない', () => {
    const home = join(base, 'home')
    const outDir = join(home, 'backups/chatpinet/imports')
    const out = join(outDir, 'main-4.json')
    const envs: Record<string, string>[] = [{ HOME: home, USERPROFILE: home }, { HOME: home, USERPROFILE: home, IMPORT_DIR: '' }]
    for (const env of envs) {
      mkdirSync(outDir, { recursive: true })
      chmodSync(outDir, 0o755)
      writeFileSync(out, '{}', { mode: 0o644 })
      chmodSync(out, 0o644)
      const r = run([join(base, 'v1'), 'main-4'], env)
      expect(r.status, r.stderr).toBe(0)
      expect((JSON.parse(readFileSync(out, 'utf8')) as { head?: { source: string } }).head?.source).toBe('v1')
      expect(statSync(out).mode & 0o777).toBe(0o600)
      expect(statSync(outDir).mode & 0o777).toBe(0o755)
      expect(readdirSync(outDir)).toEqual(['main-4.json']) // 一時のファイルを残さない
    }
  })

  it('置き換えに失敗したら誤りで終わり、一時のファイルを残さない', () => {
    const outDir = join(base, 'out-fail')
    mkdirSync(join(outDir, 'main-6.json'), { recursive: true }) // 同じ名前のフォルダー = rename が失敗する
    const r = run([join(base, 'v1'), 'main-6'], { IMPORT_DIR: outDir })
    expect(r.status).not.toBe(0)
    expect(readdirSync(outDir)).toEqual(['main-6.json'])
  })

  it('IMPORT_DIR が相対のパスなら書かずに止める(番号 2)', () => {
    const r = run([join(base, 'v1'), 'main-5'], { npm_lifecycle_event: 'import:v1', INIT_CWD: base, IMPORT_DIR: 'imports' })
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('絶対のパス')
    for (const where of [join(base, 'imports'), join(dirname(script), '../../imports')]) expect(existsSync(where), where).toBe(false)
  })

  it('DO の名前でなければ使い方を出して止める(番号 2)', () => {
    const outDir = join(base, 'out-name')
    for (const name of ['../x', 'main-0', 'other']) {
      const r = run([join(base, 'v1'), name], { IMPORT_DIR: outDir })
      expect(r.status, name).toBe(2)
      expect(r.stderr).toContain('使い方')
    }
    expect(() => readdirSync(outDir)).toThrow() // 置き場も作らない
  })

  it('--owner で保存条件の持ち主のメールを渡す(無ければ一覧を出して書かない・形が違えば使い方を出す)', () => {
    const outDir = join(base, 'out-owner')
    const missing = run([join(base, 'v1-saved'), 'main-8'], { IMPORT_DIR: outDir })
    expect(missing.status).toBe(1)
    expect(missing.stderr).toContain('--owner x=<メール>')
    for (const bad of [['--owner'], ['--owner', 'x'], ['--owner', '=a@example.com'], ['--owner', 'x=a@example.com', '--owner', 'x=b@example.com']]) {
      const r = run([join(base, 'v1-saved'), 'main-8', ...bad], { IMPORT_DIR: outDir })
      expect(r.status, bad.join(' ')).toBe(2)
      expect(r.stderr).toContain('使い方')
    }
    const r = run([join(base, 'v1-saved'), '--owner', 'x=x@example.com', 'main-8'], { IMPORT_DIR: outDir })
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toMatch(/saved_search\t1 行/)
    expect(r.stdout).toMatch(/user\t1 行/)
  })

  it('値が検査に通らなければ一覧を出して書かない(番号 1)', () => {
    const outDir = join(base, 'out-bad')
    const r = run([join(base, 'v1-bad'), 'main-3'], { IMPORT_DIR: outDir })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('records.jsonl:1')
    expect(() => readdirSync(outDir)).toThrow()
  })
})
