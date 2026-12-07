// ビュー(基盤 §13・データモデル §2 の 18)。書く = テーブル VW、枠とブリッジの読み = テーブル BR
import { BRIDGE_VERSION, withPrelude } from '../../shared/contracts/bridge'
import { canonicalJson } from '../../shared/canonical-json'
import { condition as conditionShape, CONDITION_COMMON_ITEMS, SORT_COMMON_ITEMS, withinConditionLimits, type ConditionGroup } from '../../shared/contracts/condition'
import { nowIso } from '../../shared/dates'
import { refuse, route } from '../http/define'
import { actorOf } from '../http/via'
import { allFields, fieldsOfModule, moduleById, optionsOfModule } from '../db/modules'
import { recordById, tagsOf } from '../db/records'
import { ok, transact, transactOk, type Tx } from '../db/run'
import { allViews, bridgeRowsByIds, insertView, insertViewRevision, revisionOfView, revisionsOfView, updateView, viewById, viewByName, viewMetaById, type ViewSummaryRow } from '../db/views'
import { conditionIssues, loadContext, runQuery, type ConditionIssue } from '../services/condition'
import { configOf, fieldView, optionsByField } from '../services/fields'

type FieldRow = ReturnType<typeof fieldsOfModule>['schema']['_zod']['output']
type Uses = Record<string, number>
const usesOf = (row: { uses: string }) => JSON.parse(row.uses) as Uses

/** 使う項目のうち廃止したフィールドの別名 */
const archivedAliasesOf = (uses: Uses, byId: ReadonlyMap<number, FieldRow>) =>
  Object.entries(uses)
    .filter(([, id]) => byId.get(id)?.archived_at != null)
    .map(([a]) => a)

/** 一覧と 1 件の共通の形(outdated・archivedAliases・undeclaredFieldCount = 契約の viewSummary の説明) */
function summary(v: ViewSummaryRow, fields: readonly FieldRow[]) {
  const uses = usesOf(v)
  const byId = new Map(fields.map((f) => [f.id, f]))
  const declared = new Set(Object.values(uses))
  return {
    id: v.id,
    moduleId: v.module_id,
    name: v.name,
    archived: v.archived_at !== null,
    version: v.version,
    bridgeVersion: v.bridge_version,
    outdated: v.bridge_version !== BRIDGE_VERSION,
    archivedAliases: archivedAliasesOf(uses, byId),
    undeclaredFieldCount: fields.filter((f) => f.archived_at === null && !declared.has(f.id)).length,
    updatedAt: v.updated_at,
  }
}

/** uses の検査(VW5・VW6)。null = 通す */
function checkUses(t: Tx, moduleId: number, uses: Uses) {
  const fields = t.all(fieldsOfModule(moduleId))
  const byId = new Map(fields.map((f) => [f.id, f]))
  const unknown = Object.values(uses).filter((id) => !byId.has(id))
  if (unknown.length > 0) {
    const options = optionsByField(t.all(optionsOfModule(moduleId)))
    return t.refuse('unknown_field', { unknown: unknown.map(String), fields: fields.map((f) => fieldView(f, options.get(f.id) ?? [])) }) // VW5
  }
  if (Object.values(uses).some((id) => byId.get(id)?.type === 'relation')) return t.refuse('invalid_value') // VW6
  return null
}

/** 枠とブリッジの読みの前の共通の判定(BR2〜BR4)。version = 親が開いたときのビューの version */
function gate<V extends ViewSummaryRow>(t: Tx, v: V | null, version: number) {
  if (!v) return t.refuse('not_found') // BR2
  if (v.version !== version) return t.refuse('version_conflict') // BR3
  if (v.bridge_version !== BRIDGE_VERSION) return t.refuse('view_outdated') // BR4
  return { ok: true, view: v } as const
}

/** ブリッジの読み: 判定(gate)を通したビューと、宣言した有効なフィールド(別名つき)。HTML は読まない */
function openView(t: Tx, viewId: number, version: number) {
  const g = gate(t, t.first(viewMetaById(viewId)), version)
  if (!g.ok) return g
  const v = g.view
  const fields = new Map(t.all(fieldsOfModule(v.module_id)).map((f) => [f.id, f]))
  const live = Object.entries(usesOf(v)).flatMap(([alias, id]) => {
    const f = fields.get(id)
    return f && f.archived_at === null ? [{ alias, field: f }] : []
  })
  return { ok: true, view: v, live, fields } as const
}

type Live = { alias: string; field: FieldRow }[]

/** ブリッジのレコードの形(共通項目と、宣言した有効なフィールドの値を別名で) */
function toBridgeRecord(r: { id: number; title: string; vals: string; created_at: string; updated_at: string }, tags: string[], live: Live, labels: ReadonlyMap<number, string>) {
  return { id: r.id, title: r.title, tags, createdAt: r.created_at, updatedAt: r.updated_at, values: valuesOf(JSON.parse(r.vals) as Record<string, unknown>, live, labels) }
}

/** 値を別名で返す(宣言した有効なフィールドだけ。選択肢は id でなくラベル = BR7) */
function valuesOf(vals: Record<string, unknown>, live: Live, optionLabels: ReadonlyMap<number, string>) {
  const out: Record<string, unknown> = {}
  for (const { alias, field } of live) {
    const v = vals[String(field.id)]
    if (v === undefined) continue
    out[alias] = field.type === 'enum' ? (Array.isArray(v) ? v.map((x) => optionLabels.get(x as number) ?? null) : (optionLabels.get(v as number) ?? null)) : v
  }
  return out
}

/** 別名の行き先(id と、選択肢のラベル → id。廃止した選択肢は含めない = BR5) */
type Target = { id: number; optionIds: ReadonlyMap<string, number> | null }

/** 条件木と並びの別名を id に、選択肢のラベルを id に直す。宣言に無い別名・廃止したフィールドの別名・無いラベルは issues に挙げる(BR5) */
function translate(root: unknown, sortField: string | undefined, resolve: (alias: string) => Target | undefined) {
  const issues: ConditionIssue[] = []
  // 節(オブジェクト)と、その children の配列だけをたどる(配列の中の配列はたどらず、形の検査 = BR1 に落とす。深さは withinConditionLimits が先に見る)
  const walk = (n: unknown, path: string): unknown => {
    if (typeof n !== 'object' || n === null || Array.isArray(n)) return n
    const out: Record<string, unknown> = {}
    let target: Target | undefined
    for (const [k, v] of Object.entries(n)) {
      if (k === 'field' && !(CONDITION_COMMON_ITEMS as readonly string[]).includes(v as string)) {
        // ビューは別名だけで指す(フィールドの id を直に送ると宣言の外を読めるので断る)
        target = typeof v === 'string' ? resolve(v) : undefined
        if (target === undefined) issues.push({ path: `${path}.field`, reason: 'unknown_field' })
        out[k] = target?.id ?? 1
      } else out[k] = k === 'children' && Array.isArray(v) ? v.map((c, i) => walk(c, `${path}.children.${i}`)) : v
    }
    // 選択肢の値はラベルで受ける(読みと同じ形で往復する)
    if (target?.optionIds && 'value' in out) {
      // 選択肢の id を直に送ると廃止した選択肢の断りを抜けるので、ラベルだけを受ける
      const id = typeof out.value === 'string' ? target.optionIds.get(out.value) : undefined
      if (id === undefined) issues.push({ path: `${path}.value`, reason: 'invalid_value' })
      out.value = id ?? 1
    }
    return out
  }
  const tree = walk(root, 'condition')
  let sort: string | undefined = sortField
  if (sortField !== undefined && !(SORT_COMMON_ITEMS as readonly string[]).includes(sortField)) {
    const target = resolve(sortField)
    if (target === undefined) issues.push({ path: 'sortField', reason: 'unknown_field' })
    sort = String(target?.id ?? 1)
  }
  return { tree, sort, issues }
}

/** 履歴の一覧の 1 行の形 */
const revisionSummaryOf = (r: { version: number; name: string; archived: number; bridge_version: number; via: 'screen' | 'mcp'; created_at: string }) => ({
  version: r.version,
  name: r.name,
  archived: r.archived === 1,
  bridgeVersion: r.bridge_version,
  via: r.via,
  createdAt: r.created_at,
})

export const viewRoutes = [
  route('GET /api/views', (c) =>
    ok(
      transactOk(c.get('db'), (t) => {
        const byModule = new Map<number, FieldRow[]>()
        for (const f of t.all(allFields())) byModule.set(f.module_id, [...(byModule.get(f.module_id) ?? []), f])
        return { views: t.all(allViews()).map((v) => summary(v, byModule.get(v.module_id) ?? [])) }
      }),
    ),
  ),

  route('GET /api/views/:viewId', (c, { params }) =>
    transact(c.get('db'), (t) => {
      const v = t.first(viewById(params.viewId))
      if (!v) return t.refuse('not_found')
      return ok({ ...summary(v, t.all(fieldsOfModule(v.module_id))), intent: v.intent, html: v.html, uses: usesOf(v) })
    }),
  ),

  // 履歴(管理の読み。古いビュー・廃止したビューも読める = 戻すと作り直しの入力)。一覧は HTML を含めず、1 つを読むと全体
  route('GET /api/views/:viewId/revisions', (c, { params }) =>
    transact(c.get('db'), (t) => {
      if (!t.first(viewMetaById(params.viewId))) return t.refuse('not_found')
      return ok({ revisions: t.all(revisionsOfView(params.viewId)).map(revisionSummaryOf) })
    }),
  ),
  route('GET /api/views/:viewId/revisions/:version', (c, { params }) =>
    transact(c.get('db'), (t) => {
      const r = t.first(revisionOfView(params.viewId, params.version))
      if (!r) return t.refuse('not_found')
      return ok({ ...revisionSummaryOf(r), intent: r.intent, html: r.html, uses: usesOf(r) })
    }),
  ),

  route('POST /api/modules/:moduleId/views', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      if (!t.first(moduleById(params.moduleId))) return t.refuse('not_found') // VW2
      if (t.first(viewByName(params.moduleId, body.name))) return t.refuse('duplicate_name') // VW4
      const refused = checkUses(t, params.moduleId, body.uses)
      if (refused) return refused
      const now = nowIso()
      const [w] = t.run(insertView(params.moduleId, body.name, now))
      const actor = actorOf(c)
      t.run(insertViewRevision({ viewId: w.lastRowId, version: 1, name: body.name, archived: false, intent: body.intent, html: body.html, uses: body.uses, bridgeVersion: body.bridgeVersion, ...actor }, now))
      return ok({ id: w.lastRowId, version: 1 }) // VW7
    }),
  ),

  route('PUT /api/views/:viewId', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      const v = t.first(viewById(params.viewId))
      if (!v) return t.refuse('not_found') // VW2
      if (v.version !== body.baseVersion) return t.refuse('version_conflict') // VW3
      const same = t.first(viewByName(v.module_id, body.name))
      if (same && same.id !== v.id) return t.refuse('duplicate_name') // VW4
      const refused = checkUses(t, v.module_id, body.uses)
      if (refused) return refused
      const unchanged =
        v.name === body.name &&
        (v.archived_at !== null) === body.archived &&
        v.intent === body.intent &&
        v.html === body.html &&
        v.bridge_version === body.bridgeVersion &&
        canonicalJson(usesOf(v)) === canonicalJson(body.uses)
      if (unchanged) return ok({ id: v.id, version: v.version }) // VW9
      const now = nowIso()
      const version = v.version + 1
      const archivedAt = body.archived ? (v.archived_at ?? now) : null
      t.run(updateView({ id: v.id, name: body.name, archivedAt, version }, now))
      t.run(insertViewRevision({ viewId: v.id, version, name: body.name, archived: body.archived, intent: body.intent, html: body.html, uses: body.uses, bridgeVersion: body.bridgeVersion, ...actorOf(c) }, now))
      return ok({ id: v.id, version }) // VW8
    }),
  ),

  // 枠: 前置き(WebRTC を消す)をビューの HTML の頭に足す。CSP は束ねの助け手が付ける(worker/http/define.ts)
  route('GET /api/views/:viewId/frame', (c, { params, query }) =>
    transact(c.get('db'), (t) => {
      const g = gate(t, t.first(viewById(params.viewId)), query.version)
      if (!g.ok) return g
      return ok(withPrelude(g.view.html)) // BR7
    }),
  ),

  route('GET /api/views/:viewId/bridge/definition', (c, { params, query }) =>
    transact(c.get('db'), (t) => {
      const o = openView(t, params.viewId, query.version)
      if (!o.ok) return o
      const mod = t.first(moduleById(o.view.module_id))
      if (!mod) throw new Error('bridge: 起きない(ビューのモジュールは外部キーで守る)')
      const options = optionsByField(t.all(optionsOfModule(o.view.module_id)))
      return ok({
        module: { label: mod.label },
        fields: o.live.map(({ alias, field }) => ({
          alias,
          label: field.label,
          type: field.type,
          multiple: configOf(field).multiple === true,
          options: (options.get(field.id) ?? []).map((x) => ({ label: x.label, archived: x.archived_at !== null })),
        })),
        archivedAliases: archivedAliasesOf(usesOf(o.view), o.fields),
      }) // BR7
    }),
  ),

  route('POST /api/views/:viewId/bridge/query', (c, { params, body }) => {
    // BR1: 形だけを先に見る(深さと節の数の上限を先に見てから、別名をどれも仮の id 1 にして、条件木の契約に通す)
    if (!withinConditionLimits(body.condition)) return refuse('invalid_body', [{ path: 'condition', message: '条件木の深さか節の数が上限を超える' }])
    const shapeOnly = translate(body.condition, body.sortField, () => ({ id: 1, optionIds: null }))
    if (!conditionShape.safeParse(shapeOnly.tree).success) return refuse('invalid_body', [{ path: 'condition', message: '条件木の形が契約に合わない' }])
    return transact(c.get('db'), (t) => {
      const o = openView(t, params.viewId, body.version)
      if (!o.ok) return o
      const options = t.all(optionsOfModule(o.view.module_id))
      const byField = optionsByField(options)
      const byAlias = new Map<string, Target>(
        o.live.map((l) => [
          l.alias,
          {
            id: l.field.id,
            optionIds: l.field.type === 'enum' ? new Map((byField.get(l.field.id) ?? []).filter((x) => x.archived_at === null).map((x) => [x.label, x.id])) : null,
          },
        ]),
      )
      const { tree, sort, issues } = translate(body.condition, body.sortField, (a) => byAlias.get(a))
      const cond = conditionShape.parse(tree) as ConditionGroup
      const all = [...issues, ...conditionIssues(cond, sort, loadContext(t, o.view.module_id, cond))]
      if (all.length > 0) return t.refuse('invalid_condition', { issues: all }) // BR5
      const matched = runQuery(t, { moduleId: o.view.module_id, hiddenFor: null, condition: cond, sortField: sort ?? null, sortDirection: body.sortDirection ?? 'desc' })
      const offset = body.offset ?? 0
      const page = matched.slice(offset, offset + (body.limit ?? 50))
      const rows = new Map(t.all(bridgeRowsByIds(page)).map((r) => [r.id, r]))
      const labels = new Map(options.map((x) => [x.id, x.label]))
      return ok({
        total: matched.length,
        records: page.map((id) => {
          const r = rows.get(id)
          if (!r) throw new Error('bridge: 起きない(同じ tx で読んだ id)')
          return toBridgeRecord(r, JSON.parse(r.tags) as string[], o.live, labels)
        }),
      }) // BR7
    })
  }),

  route('GET /api/views/:viewId/bridge/records/:recordId', (c, { params, query }) =>
    transact(c.get('db'), (t) => {
      const o = openView(t, params.viewId, query.version)
      if (!o.ok) return o
      const rec = t.first(recordById(params.recordId))
      if (!rec || rec.deleted_at !== null || rec.module_id !== o.view.module_id) return t.refuse('not_found') // BR6
      const tags = t
        .all(tagsOf(rec.id))
        .map((x) => x.name)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      const labels = new Map(t.all(optionsOfModule(o.view.module_id)).map((x) => [x.id, x.label]))
      return ok({ ...toBridgeRecord(rec, tags, o.live, labels), body: rec.body }) // BR7
    }),
  ),
]

