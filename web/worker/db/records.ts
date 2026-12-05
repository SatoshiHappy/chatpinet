import { z } from "zod";
import { read, write } from "./run";

const recordRow = z.strictObject({
  id: z.number(),
  module_id: z.number(),
  title: z.string(),
  body: z.string(),
  vals: z.string(),
  notes: z.string(),
  version: z.number(),
  deleted_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
const listRow = z.strictObject({
  id: z.number(),
  module_id: z.number(),
  title: z.string(),
  vals: z.string(),
  updated_at: z.string(),
});

export const recordById = read(
  "SELECT id, module_id, title, body, vals, notes, version, deleted_at, created_at, updated_at FROM record WHERE id = ?",
  recordRow,
  (id: number) => [id],
);
/** 一覧(消したレコードを除く・更新の新しい順)。絞り込みと並び替えはスライス 2 */
export const recordsOfModule = read(
  "SELECT id, module_id, title, vals, updated_at FROM record WHERE module_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC",
  listRow,
  (moduleId: number) => [moduleId],
);
export const tagsOf = read(
  "SELECT t.id, t.name FROM record_tag rt JOIN tag t ON t.id = rt.tag_id WHERE rt.record_id = ? ORDER BY t.id",
  z.strictObject({ id: z.number(), name: z.string() }),
  (recordId: number) => [recordId],
);
export const refsOf = read(
  "SELECT field_id, target_record_id FROM record_ref WHERE record_id = ? ORDER BY field_id, target_record_id",
  z.strictObject({ field_id: z.number(), target_record_id: z.number() }),
  (recordId: number) => [recordId],
);
/** 指す先を題と一緒に(消した指す先も出す = テーブル VS の VS8) */
export const refTargetsOf = read(
  "SELECT rr.field_id, r.id, r.module_id, r.title, r.vals, r.deleted_at FROM record_ref rr JOIN record r ON r.id = rr.target_record_id WHERE rr.record_id = ? ORDER BY rr.field_id, r.id",
  z.strictObject({
    field_id: z.number(),
    id: z.number(),
    module_id: z.number(),
    title: z.string(),
    vals: z.string(),
    deleted_at: z.string().nullable(),
  }),
  (recordId: number) => [recordId],
);
/** このレコードを指すレコード(消したものを除く) */
export const referrersOf = read(
  "SELECT rr.field_id, r.id, r.module_id, r.title, r.vals FROM record_ref rr JOIN record r ON r.id = rr.record_id WHERE rr.target_record_id = ? AND r.deleted_at IS NULL ORDER BY rr.field_id, r.id",
  z.strictObject({
    field_id: z.number(),
    id: z.number(),
    module_id: z.number(),
    title: z.string(),
    vals: z.string(),
  }),
  (recordId: number) => [recordId],
);
/** 一覧の列(list_order のある有効なフィールド。関連を除く = テーブル VS の VS3・VS4)。つながったレコードの短い説明の値を絞る(テーブル RD の RD5) */
export const listColumnFields = read(
  "SELECT id, module_id FROM field WHERE list_order IS NOT NULL AND archived_at IS NULL AND type <> 'relation'",
  z.strictObject({ id: z.number(), module_id: z.number() }),
  () => [],
);
/** 関連の指す先の候補の検査(VL14〜VL16): 指す先のモジュールのレコードか(消したものを含む) */
export const recordModuleOf = read(
  "SELECT module_id FROM record WHERE id = ?",
  z.strictObject({ module_id: z.number() }),
  (id: number) => [id],
);

export const tagByName = read(
  "SELECT id, name FROM tag WHERE name = ?",
  z.strictObject({ id: z.number(), name: z.string() }),
  (name: string) => [name],
);
export const insertTag = write(
  "INSERT INTO tag (name, created_at, updated_at) VALUES (?, ?, ?)",
  (name: string, now: string) => [name, now, now],
);
export const deleteRecordTags = write(
  "DELETE FROM record_tag WHERE record_id = ?",
  (recordId: number) => [recordId],
);
export const insertRecordTag = write(
  "INSERT INTO record_tag (record_id, tag_id) VALUES (?, ?)",
  (recordId: number, tagId: number) => [recordId, tagId],
);
export const deleteRecordRefs = write(
  "DELETE FROM record_ref WHERE record_id = ?",
  (recordId: number) => [recordId],
);
export const insertRecordRef = write(
  "INSERT INTO record_ref (record_id, field_id, target_record_id) VALUES (?, ?, ?)",
  (recordId: number, fieldId: number, targetId: number) => [
    recordId,
    fieldId,
    targetId,
  ],
);

export type RecordContent = {
  title: string;
  body: string;
  vals: string;
  notes: string;
};

export const insertRecord = write(
  "INSERT INTO record (module_id, title, body, vals, notes, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)",
  (moduleId: number, v: RecordContent, now: string) => [
    moduleId,
    v.title,
    v.body,
    v.vals,
    v.notes,
    now,
    now,
  ],
);
/** 直す・戻す(戻すは消した印も外す = テーブル RS の RS5。直すは消したレコードを RW2 で先に断る) */
export const updateRecord = write(
  "UPDATE record SET title = ?, body = ?, vals = ?, notes = ?, version = ?, deleted_at = NULL, updated_at = ? WHERE id = ?",
  (id: number, v: RecordContent, version: number, now: string) => [
    v.title,
    v.body,
    v.vals,
    v.notes,
    version,
    now,
    id,
  ],
);
/** 消す(テーブル DL の DL4。行は残し deleted_at を入れる = §2 の 3) */
export const markRecordDeleted = write(
  "UPDATE record SET deleted_at = ?, version = ?, updated_at = ? WHERE id = ?",
  (id: number, version: number, now: string) => [now, version, now, id],
);
