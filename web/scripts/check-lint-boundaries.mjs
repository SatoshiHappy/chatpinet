// 依存の向きの lint(.oxlintrc.json の no-restricted-imports・no-restricted-properties。基盤 §9)と画面の lint(react/no-danger)が効いているかを、
// 違反の見本で毎回確かめる(npm test の最初のステップ)。override の files の直し・規則の重なりで黙って外れたら落ちる。
// 見本のファイルをその置き場に一時に作り、oxlint を掛けて、破る見本は落ち、許す見本は通ることを見る(終わったら必ず消す)
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const NAME = '__lint_probe'

/** [置き場, 文, 落ちるか, 規則(省くと no-restricted-imports)] */
const PROBES = [
  ['src/lib', "import { x } from '../../worker/app'", true],
  ['src/lib', "import { z } from 'zod'", true],
  ['src/lib', "import type { Res } from '../../shared/contracts'", false],
  ['src/lib', "import { contracts } from '../../shared/contracts'", true],
  ['src/lib', "import { pathOf } from '../../shared/contracts/paths'", false],
  // 部品のライブラリは components/ui の中だけ(docs の 仕様/見た目.md の「部品」)
  ['src/pages', "import { Slot } from 'radix-ui'", true],
  ['src/lib', "import { Drawer } from 'vaul'", true],
  ['src/pages', "import { toast } from 'sonner'", true],
  ['src/components/ui', "import { Slot } from 'radix-ui'", false],
  ['src/components/ui', "import { toast } from 'sonner'", false],
  ['src/components/ui', "import { x } from '../../../worker/app'", true],
  ['src/components/ui', "import { z } from 'zod'", true],
  // cn は components/ui/cn.ts の設定済みのものだけ(パッケージの cn は styles.css の独自の字の大きさを消す)
  ['src/pages', "import { cn } from 'cn'", true],
  ['src/components/ui', "import { cn } from 'cn'", true],
  ['src/components/ui', "import { createCn } from 'cn/config'", false],
  ['src/pages', "import { twMerge } from 'cn/config'", true],
  ['shared', "import { x } from '../worker/app'", true],
  ['shared', "import { x } from '../src/lib/x'", true],
  ['shared', "import { z } from 'zod'", true],
  ['shared/contracts', "import { x } from '../../worker/app'", true],
  ['shared/contracts', "import { z } from 'zod'", false],
  ['worker', "import { x } from './routes/records'", true],
  ['worker', "import { x } from '../src/lib/x'", true],
  ['worker/routes', "import { x } from './modules'", true],
  ['worker/routes', "import { x } from '../app'", true],
  ['worker/routes', "import { x } from '../store'", true],
  ['worker/routes', "import { x } from '../mcp/server'", true],
  ['worker/routes', "import { x } from '../services/records'", false],
  ['worker/routes', "import type { AppEnv } from '../types'", false],
  ['worker/http', "import { x } from '../services/records'", true],
  ['worker/http', "import { x } from '../domain/store'", true],
  ['worker/http', "import { x } from '../db/run'", false],
  ['worker/mcp', "import { x } from '../db/run'", true],
  ['worker/mcp', "import { x } from '../services/records'", true],
  ['worker/mcp', "import { x } from '../http/via'", false],
  ['worker/services', "import { x } from '../routes/records'", true],
  ['worker/services', "import { x } from '../http/define'", true],
  ['worker/services', "import { x } from '../db/records'", false],
  ['worker/domain', "import { x } from '../db/run'", true],
  ['worker/domain', "import type { X } from '../db/run'", false],
  ['worker/domain', "import { x } from '../services/records'", true],
  ['worker/db', "import { x } from '../domain/store'", true],
  ['worker/db', "import { x } from '../services/records'", true],
  ['worker/db', "import { x } from '../../shared/normalize'", false],
  // DO のストレージ・運用のバケット・stub に触れてよい所(基盤 §3・§8)
  ['worker/routes', 'declare const db: { store: unknown }\nexport const s = db.store', true, 'no-restricted-properties'],
  ['worker/services', 'declare const db: { store: unknown }\nexport const s = db.store', true, 'no-restricted-properties'],
  ['worker/routes', 'declare const env: { OPS: unknown }\nexport const s = env.OPS', true, 'no-restricted-properties'],
  ['worker/routes', 'declare const env: { STORE: unknown }\nexport const s = env.STORE', true, 'no-restricted-properties'],
  ['worker/db', 'declare const ctx: { storage: unknown }\nexport const s = ctx.storage', true, 'no-restricted-properties'],
  ['worker', 'declare const s: { exec(): void }\ns.exec()\nexport {}', true, 'no-restricted-properties'],
  // HTML の文字列を DOM に入れない(メモの Markdown も React の要素で描く = 見た目.md の表 MD)
  ['src/components/list', 'export const Probe = () => <div dangerouslySetInnerHTML={{ __html: "<b>a</b>" }} />', true, 'no-danger'],
  ['src/components/ui', 'export const Probe = () => <div dangerouslySetInnerHTML={{ __html: "<b>a</b>" }} />', true, 'no-danger'],
  ['src/components/list', 'export const Probe = () => <div>a</div>', false, 'no-danger'],
]

// components/ui の override は、src の override の禁止を写して UI_ONLY(部品のライブラリと cn の中身)だけを外したもの(oxlint は override ごとに規則の設定を丸ごと置き換えるため)。
// src の側に禁止を足して写し忘れると、components/ui だけで黙って外れるので、2 つの組が合うかを見る
// components/ui の中だけで読んでよいもの(部品のライブラリと cn の中身)は、ui の側に無くてよい
const UI_ONLY = ['radix-ui', 'cn/**']
const overrides = JSON.parse(readFileSync(join(root, '.oxlintrc.json'), 'utf8')).overrides
const optionsOf = (glob) => overrides.find((o) => o.files.includes(glob)).rules['no-restricted-imports'][1]
const srcOpt = optionsOf('src/**/*.tsx')
const uiOpt = optionsOf('src/components/ui/**/*.tsx')
// group と名前だけでなく、allowTypeImports・importNames・message まで同じかを見る
const groups = (opt) => JSON.stringify([opt.patterns, opt.paths ?? []])
const expected = groups({ ...srcOpt, patterns: srcOpt.patterns.filter((p) => !p.group.some((g) => UI_ONLY.includes(g))) })
if (groups(uiOpt) !== expected) {
  console.error(`components/ui の override の禁止が、src の override(UI_ONLY = 部品のライブラリと cn の中身を除く)と合わない:\n  src: ${expected}\n  ui:  ${groups(uiOpt)}`)
  process.exitCode = 1
}

// JSX の見本は .tsx に置く
const files = PROBES.map(([dir, line], i) => join(dir, `${NAME}${i}.${line.includes('<') ? 'tsx' : 'ts'}`))
try {
  PROBES.forEach(([, line], i) => writeFileSync(join(root, files[i]), `${line}\nexport const probe${i} = 1\n`))
  let out = ''
  try {
    out = execFileSync('npx', ['oxlint', '--format', 'unix', ...files], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    out = `${e.stdout ?? ''}${e.stderr ?? ''}`
  }
  const problems = []
  PROBES.forEach(([dir, line, shouldFail, rule = 'no-restricted-imports'], i) => {
    const hit = out.split('\n').some((l) => l.startsWith(files[i]) && l.includes(rule))
    if (hit !== shouldFail) problems.push(`${dir}: ${line} → ${shouldFail ? '落ちるはずが通った' : '通るはずが落ちた'}`)
  })
  if (problems.length > 0) {
    console.error(`依存の向きの lint が見本と合わない(${problems.length} 件):\n${problems.join('\n')}`)
    process.exitCode = 1
  } else {
    console.log(`依存の向きの lint: 見本 ${PROBES.length} 個のとおり(破る ${PROBES.filter((p) => p[2]).length}・許す ${PROBES.filter((p) => !p[2]).length})`)
  }
} finally {
  for (const f of files) rmSync(join(root, f), { force: true })
}
