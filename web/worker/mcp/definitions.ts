// 定義のツール(基盤 §10.1: list_modules・add_module・update_module・add_field・update_field・add_option・update_option)。
// 定義を直すツールは廃止したモジュール・フィールド・選択肢も名前で受ける(廃止をやめるため = MN2・MN4・MN6)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { Res } from '../../shared/contracts'
import { pathOf } from '../../shared/contracts/paths'
import { AI_TYPES, FIELD_TYPE_NAMES } from '../../shared/field-types'
import { MODULE_COLORS, MODULE_ICONS, OPTION_COLORS } from '../../shared/module-looks'
import { unitOrShortLabelMisplaced } from '../../shared/field-types'
import { ROW_ITEMS_MAX, ROW_LINES_MAX } from '../../shared/row-layout'
import { ADD, isOk, READ, REPLACE, refuse, tool, type ApiError, type Call } from './call'
import { Defs, okBody, similarFields, type Field, type Mod } from './names'

const moduleArg = z.string().describe('モジュールの name')
const fieldArg = z.string().describe('フィールドの name')
const nameArg = z.string().describe('英小文字・数字・_(先頭は英小文字)。後から変えられる')
const blockArg = z.string().describe('置くブロックの名前(画面の見出し)。無ければ末尾に作る')
// モジュールのマーク(データモデル §2 の 16)。AI がモジュールを足すとき、中身に合うものをその場で選んで付ける。null = 選んでいない(灰色の丸に頭文字)に戻す
const iconArg = z.enum(MODULE_ICONS).nullable().describe('画面に出す線のアイコン(lucide の名前)')
const colorArg = z.enum(MODULE_COLORS).nullable().describe('画面に出すモジュールの色')
/** 行の形(名前で受ける。データモデル §2.24) */
const rowItemArg = z.union([z.string().describe('フィールドの name'), z.strictObject({ range: z.tuple([z.string(), z.string()]).describe('下限と上限の integer のフィールドの name') })])
const rowLayoutArg = z
  .strictObject({ lines: z.array(z.array(rowItemArg).min(1).max(ROW_ITEMS_MAX)).min(1).max(ROW_LINES_MAX) })
  .describe(
    [
      'レコードの行の形(一覧・ホーム・検索の行。1 段目は題で固定)。lines[0] = 2 段目・lines[1] = 3 段目の項目(左から)。null = 既定(一覧の列 = listOrder から作る、項目名つきの行)。',
      '項目名は出さず、型で見せ方が決まる: rating = 星・enum = 選択肢の色のバッジ(色は update_option)・tristate = ◯✕? と短い名前(update_field の shortLabel)のバッジ・数 = 値と単位(update_field の unit)・text = 字。',
      '{ range: [下限, 上限] } は 2 つの integer を「下限〜上限 単位」にまとめる。relation と同じフィールドの 2 回は書けない。',
    ].join(''),
  )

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
        'モジュールの name・表示名・説明・まとまり・アイコンと色(null = 選んでいない に戻す)・レコードの行の形を直す、廃止する(archived: true)、廃止をやめる(archived: false)。廃止はレコードを消さず、AI と画面の候補から外すだけ。送らないものは変えない。名前・表示名・説明・行の形の直しは履歴に残らない。',
      inputSchema: {
        module: moduleArg.describe('モジュールの今の name(廃止したものも)'),
        name: nameArg.optional(),
        label: z.string().optional(),
        description: z.string().optional(),
        category: z.string().optional(),
        icon: iconArg.optional(),
        color: colorArg.optional(),
        rowLayout: rowLayoutArg.nullable().optional(),
        archived: z.boolean().optional(),
      },
      annotations: REPLACE,
    },
    tool(async ({ module, rowLayout, ...patch }) => {
      const defs = await Defs.load(call)
      const m = defs.module(module, { archived: true })
      // 名前を id に直す(無い名前は unknown_field。フィールドの型・重なりの検査は API = テーブル LY)
      const layout = rowLayout == null ? rowLayout : { lines: rowLayout.lines.map((line) => line.map((item) => defs.rowItem(m, item))) }
      const reply = await call(pathOf('PATCH /api/modules/:moduleId', { moduleId: m.id }), { method: 'PATCH', json: { ...patch, rowLayout: layout } })
      // 行の形の断り(テーブル LY の LY3〜LY6)は、API の理由(detail の rowLayout)のまま返し、書ける形を添える
      if (layout != null && !isOk(reply) && (reply.body as ApiError).error === 'invalid_value')
        refuse(
          'invalid_value',
          (reply.body as ApiError).detail,
          'detail の rowLayout が理由(not_in_module = そのモジュールに無い・relation = relation は書けない・duplicate = 同じフィールドは 1 回だけ・range_type = range は別々の 2 つの integer)。list_modules で型を確かめて直す',
        )
      okBody(defs, reply)
      const after = await Defs.load(call)
      return { module: after.describeModule(after.moduleById(m.id)) }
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
        type: z.enum(FIELD_TYPE_NAMES).describe(`型: ${AI_TYPES}`),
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
        'フィールドの name・表示名・説明・ブロック・一覧の列・単位・短い名前を直す、廃止する(archived: true)、廃止をやめる(archived: false)。廃止は値を消さず、AI と画面の候補から外すだけ。型・multiple・targetModule は変えられない(変えたいときは廃止して別の name で足す)。送らないものは変えない。',
      inputSchema: {
        module: moduleArg,
        field: fieldArg.describe('フィールドの今の name(廃止したものも)'),
        name: nameArg.optional(),
        label: z.string().optional(),
        description: z.string().optional(),
        block: blockArg.nullable().optional().describe('置くブロックの名前(無ければ末尾に作る)。null = ブロックの外へ'),
        listOrder: z
          .number()
          .int()
          .nullable()
          .optional()
          .describe('一覧の列の並び(小さい順)。null = 一覧の列から外す。モジュールに行の形(rowLayout)があれば、レコードの行には行の形が効き、一覧の列は効かない'),
        unit: z.string().nullable().optional().describe('数(integer・decimal)の値の後ろに添える単位(例: 万円)。null = 無し。単位を label に書かない'),
        shortLabel: z.string().nullable().optional().describe('tristate の行のバッジの中に出す短い名前(例: 上場企業 → 上場)。null = label を使う'),
        archived: z.boolean().optional(),
      },
      annotations: REPLACE,
    },
    tool(async ({ module, field, block, ...patch }) => {
      const defs = await Defs.load(call)
      const m = defs.module(module, { archived: true })
      // フィールドを先に引く(無い名前で断るときにブロックを作らない。MN7 の代償は、後のフィールドの書き込みが断られたときだけ)
      const f = defs.definedField(m, field)
      // 単位と短い名前を使わない型に書く断り(DF4)も、ブロックを作る前に理由を添えて返す
      if (unitOrShortLabelMisplaced(f.type, patch)) refuse('invalid_value', undefined, 'unit は integer・decimal だけ、shortLabel は tristate だけに書ける(null で消すのはどの型でも)')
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
        '選択肢のラベルと色を直す、廃止する(archived: true)、廃止をやめる(archived: false)。廃止は選んである値を消さず、候補から外すだけ。ラベルを直すと、その選択肢を選んだレコード全部の表示が変わる。',
      inputSchema: {
        module: moduleArg,
        field: fieldArg,
        option: z.string().describe('選択肢の今のラベル(廃止したものも)'),
        label: z.string().optional(),
        color: z.enum(OPTION_COLORS).nullable().optional().describe('レコードの行のバッジの色(null = モジュールの色・gray = 目立たせない)。同じフィールドの選択肢は見分けられる色にする'),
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
