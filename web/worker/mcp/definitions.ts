// 定義のツール(基盤 §10.1: list_modules・add_module・update_module・add_field・update_field・add_option・update_option)。
// 定義を直すツールは廃止したモジュール・フィールド・選択肢も名前で受ける(廃止をやめるため = MN2・MN4・MN6)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { Res } from '../../shared/contracts'
import { pathOf } from '../../shared/contracts/paths'
import { FIELD_TYPE_NAMES } from '../../shared/field-types'
import { MODULE_COLORS, MODULE_ICONS } from '../../shared/module-looks'
import { ADD, READ, REPLACE, refuse, tool, type Call } from './call'
import { Defs, okBody, similarFields, type Field, type Mod } from './names'

const moduleArg = z.string().describe('モジュールの name')
const fieldArg = z.string().describe('フィールドの name')
const nameArg = z.string().describe('英小文字・数字・_(先頭は英小文字)。後から変えられる')
const blockArg = z.string().describe('置くブロックの名前(画面の見出し)。無ければ末尾に作る')
// モジュールのマーク(データモデル §2 の 16)。AI がモジュールを足すとき、中身に合うものをその場で選んで付ける。null = 選んでいない(灰色の丸に頭文字)に戻す
const iconArg = z.enum(MODULE_ICONS).nullable().describe('画面に出す線のアイコン(lucide の名前)')
const colorArg = z.enum(MODULE_COLORS).nullable().describe('画面に出すモジュールの色')

/** ブロックを名前で引き、無ければ末尾に作る(MN7。後の書き込みが断られてもブロックは残る = 代償) */
async function blockId(call: Call, defs: Defs, m: Mod, raw: string): Promise<number> {
  const name = raw.trim() // API が名前の前後の空白を除いて持つので、引くときも除く
  const b = m.blocks.find((x) => x.name === name)
  if (b) return b.id
  return okBody<{ id: number }>(defs, await call(pathOf('POST /api/modules/:moduleId/blocks', { moduleId: m.id }), { method: 'POST', json: { name } })).id
}

export function registerDefinitionTools(server: McpServer, call: Call) {
  /** 書いた後のフィールドを読み直して返す */
  async function reloadField(f: Field) {
    const after = await Defs.load(call)
    return { field: after.describeField(after.fieldById(f.id) ?? f) }
  }

  server.registerTool(
    'list_modules',
    {
      description:
        'モジュール(レコードの種類)と、それぞれのフィールド(項目)の name・意味(description)・型・選択肢の一覧。レコードを登録・直す前と、フィールドを足す前に必ず読み、既にあるフィールドの name だけを使う(同じ意味のフィールドを足さない)。',
      inputSchema: { includeArchived: z.boolean().optional().describe('true = 廃止したモジュールも出す(廃止をやめるとき)') },
      annotations: READ,
    },
    tool(async ({ includeArchived }) => {
      const defs = await Defs.load(call)
      return { modules: defs.modules.filter((m) => includeArchived === true || !m.archived).map((m) => defs.describeModule(m)) }
    }),
  )

  server.registerTool(
    'add_module',
    {
      description: 'モジュール(レコードの種類)を足す。先に list_modules で同じ意味のモジュールが無いかを確かめ、利用者が頼んだとき・足してよいと確かめたときだけ使う。icon と color は中身に合うものを選んで付ける(ほかのモジュールと色が重ならないように)。',
      inputSchema: {
        name: nameArg,
        label: z.string().describe('画面に出す名前'),
        description: z.string().optional().describe('何を入れるモジュールか(AI への説明)'),
        category: z.string().optional().describe('画面のメニューのまとまり(空 = まとめない)'),
        icon: iconArg.optional(),
        color: colorArg.optional(),
      },
      annotations: ADD,
    },
    tool(async (args) => {
      okBody(null, await call(pathOf('POST /api/modules', {}), { method: 'POST', json: args }))
      const defs = await Defs.load(call)
      return { module: defs.describeModule(defs.module(args.name, { archived: false })) }
    }),
  )

  server.registerTool(
    'update_module',
    {
      description:
        'モジュールの name・表示名・説明・まとまり・アイコンと色(null = 選んでいない に戻す)を直す、廃止する(archived: true)、廃止をやめる(archived: false)。廃止はレコードを消さず、AI と画面の候補から外すだけ。送らないものは変えない。名前・表示名・説明の直しは履歴に残らない。',
      inputSchema: {
        module: moduleArg.describe('モジュールの今の name(廃止したものも)'),
        name: nameArg.optional(),
        label: z.string().optional(),
        description: z.string().optional(),
        category: z.string().optional(),
        icon: iconArg.optional(),
        color: colorArg.optional(),
        archived: z.boolean().optional(),
      },
      annotations: REPLACE,
    },
    tool(async ({ module, ...patch }) => {
      const m = (await Defs.load(call)).module(module, { archived: true })
      okBody(null, await call(pathOf('PATCH /api/modules/:moduleId', { moduleId: m.id }), { method: 'PATCH', json: patch }))
      const defs = await Defs.load(call)
      return { module: defs.describeModule(defs.moduleById(m.id)) }
    }),
  )

  server.registerTool(
    'add_field',
    {
      description:
        'モジュールにフィールド(項目)を足す。利用者が頼んだとき・足してよいと確かめたときだけ使い、レコードの登録のついでに足さない。先に list_modules でそのモジュールのフィールドを読み、同じ意味のものがあれば足さずにそれを使う(応答の similar に似た名前のフィールドを出す)。型と multiple・targetModule は後から変えられない。',
      inputSchema: {
        module: moduleArg,
        name: nameArg,
        label: z.string().describe('画面に出す名前'),
        type: z.enum(FIELD_TYPE_NAMES as [string, ...string[]]).describe('text = 文字・integer = 整数・decimal = 小数・date = 日付(YYYY-MM-DD)・rating = 1〜5・tristate = yes/no/unknown・enum = 選択肢・relation = ほかのレコードを指す'),
        description: z.string().optional().describe('何を入れるか・単位(AI への説明)'),
        block: blockArg.optional(),
        multiple: z.boolean().optional().describe('enum・relation だけ。true = 複数を選べる(既定 false)'),
        targetModule: z.string().optional().describe('relation だけ(必須)。指す先のモジュールの name'),
        options: z.array(z.string()).optional().describe('enum だけ。選択肢のラベル(並べた順)'),
      },
      annotations: ADD,
    },
    tool(async ({ module, block, multiple, targetModule, options, ...field }) => {
      const defs = await Defs.load(call)
      const m = defs.module(module, { archived: true })
      const target = targetModule === undefined ? undefined : defs.module(targetModule, { archived: true })
      const similar = similarFields(defs, m, field.name, field.label)
      // 型と引数の組み合わせ(text の multiple・relation の targetModule の抜けなど)は API の契約が断る(invalid_body。規則を写さない = 基盤 §9)
      const hasConfig = field.type === 'enum' || field.type === 'relation' || multiple !== undefined || target !== undefined
      const config = hasConfig ? { multiple: multiple ?? false, ...(target ? { targetModuleId: target.id } : {}) } : undefined
      const blockIdValue = block === undefined ? undefined : await blockId(call, defs, m, block)
      const created = okBody<Res<'POST /api/modules/:moduleId/fields'>>(
        defs,
        await call(pathOf('POST /api/modules/:moduleId/fields', { moduleId: m.id }), { method: 'POST', json: { ...field, config, options, blockId: blockIdValue } }),
      )
      const after = await Defs.load(call)
      const added = after.fieldById(created.id)
      const all = after.describeModule(after.moduleById(m.id)).fields
      return {
        field: added ? after.describeField(added) : null,
        fields: all,
        ...(similar.length > 0
          ? { similar, hint: '似た名前のフィールドがある。同じ意味なら、足したフィールドを update_field で archived: true にし、既にある方を使う' }
          : {}),
      }
    }),
  )

  server.registerTool(
    'update_field',
    {
      description:
        'フィールドの name・表示名・説明・ブロック・一覧の列を直す、廃止する(archived: true)、廃止をやめる(archived: false)。廃止は値を消さず、AI と画面の候補から外すだけ。型・multiple・targetModule は変えられない(変えたいときは廃止して別の name で足す)。送らないものは変えない。',
      inputSchema: {
        module: moduleArg,
        field: fieldArg.describe('フィールドの今の name(廃止したものも)'),
        name: nameArg.optional(),
        label: z.string().optional(),
        description: z.string().optional(),
        block: blockArg.nullable().optional().describe('置くブロックの名前(無ければ末尾に作る)。null = ブロックの外へ'),
        listOrder: z.number().int().nullable().optional().describe('一覧の列の並び(小さい順)。null = 一覧の列から外す'),
        archived: z.boolean().optional(),
      },
      annotations: REPLACE,
    },
    tool(async ({ module, field, block, ...patch }) => {
      const defs = await Defs.load(call)
      const m = defs.module(module, { archived: true })
      // フィールドを先に引く(無い名前で断るときにブロックを作らない。MN7 の代償は、後のフィールドの書き込みが断られたときだけ)
      const f = defs.definedField(m, field)
      const blockIdValue = block === undefined || block === null ? block : await blockId(call, defs, m, block)
      okBody(defs, await call(pathOf('PATCH /api/fields/:fieldId', { fieldId: f.id }), { method: 'PATCH', json: { ...patch, blockId: blockIdValue } }))
      return reloadField(f)
    }),
  )

  server.registerTool(
    'add_option',
    {
      description: 'enum のフィールドに選択肢を足す。先に list_modules で同じ意味の選択肢が無いかを確かめる。',
      inputSchema: { module: moduleArg, field: fieldArg, label: z.string().describe('選択肢のラベル') },
      annotations: ADD,
    },
    tool(async ({ module, field, label }) => {
      const defs = await Defs.load(call)
      const f = defs.definedField(defs.module(module, { archived: true }), field)
      okBody(defs, await call(pathOf('POST /api/fields/:fieldId/options', { fieldId: f.id }), { method: 'POST', json: { label } }))
      return reloadField(f)
    }),
  )

  server.registerTool(
    'update_option',
    {
      description:
        '選択肢のラベルを直す、廃止する(archived: true)、廃止をやめる(archived: false)。廃止は選んである値を消さず、候補から外すだけ。ラベルを直すと、その選択肢を選んだレコード全部の表示が変わる。',
      inputSchema: {
        module: moduleArg,
        field: fieldArg,
        option: z.string().describe('選択肢の今のラベル(廃止したものも)'),
        label: z.string().optional(),
        archived: z.boolean().optional(),
      },
      annotations: REPLACE,
    },
    tool(async ({ module, field, option, ...patch }) => {
      const defs = await Defs.load(call)
      const f = defs.definedField(defs.module(module, { archived: true }), field)
      const o = f.options.find((x) => x.label === option)
      if (!o) refuse('unknown_option', { field: f.name, options: f.options.map((x) => ({ label: x.label, ...(x.archived ? { archived: true } : {}) })) }) // MN6
      okBody(defs, await call(pathOf('PATCH /api/options/:optionId', { optionId: o.id }), { method: 'PATCH', json: patch }))
      return reloadField(f)
    }),
  )
}
