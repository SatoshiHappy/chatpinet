// テーブル RS(レコードを戻す。データモデル §2.5)と履歴の一覧(§2 の 10・11)
import { beforeEach, describe, expect, it } from "vitest";
import {
  addField,
  addModule,
  deleteRecord,
  json,
  moduleDef,
  request,
  serveTestCerts,
} from "./helpers";
import type { Res } from "../shared/contracts";

beforeEach(() => serveTestCerts());

type Written = Res<"POST /api/records/:recordId/restore">;

const create = async (moduleId: number, body: object) => {
  const res = await request(
    `/api/modules/${moduleId}/records`,
    json("POST", body),
  );
  if (res.status !== 201)
    throw new Error(`create: ${res.status} ${await res.text()}`);
  return res.json<Written>();
};
const update = async (id: number, body: object) => {
  const res = await request(
    `/api/records/${id}`,
    json("PUT", { body: "", vals: {}, notes: {}, tags: [], refs: {}, ...body }),
  );
  if (res.status !== 200)
    throw new Error(`update: ${res.status} ${await res.text()}`);
  return res.json<Written>();
};
const restore = (id: number | string, body: unknown) =>
  request(`/api/records/${id}/restore`, json("POST", body));
const revisions = async (id: number) =>
  (await request(`/api/records/${id}/revisions`)).json<
    Res<"GET /api/records/:recordId/revisions">
  >();

// 消す API(線 1B)・廃止の API(線 1A)が main に入る前なので、消す・廃止の状態だけテーブルを直に書く(入ったら API に替える)

describe("テーブル RS", () => {
  it("RS0 パスの id が正の整数でない → 404", async () => {
    for (const bad of ["abc", "0", "01"]) {
      const res = await restore(bad, { version: 1, baseVersion: 1 });
      expect(res.status).toBe(404);
      expect((await request(`/api/records/${bad}/revisions`)).status).toBe(404);
    }
  });
  it("RS1 ボディが契約に合わない → 400 invalid_body(レコードが無くても先に断る)", async () => {
    for (const body of [
      { version: 1 },
      { version: 0, baseVersion: 1 },
      { version: 1, baseVersion: 1, extra: 1 },
      "x",
    ]) {
      const res = await restore(999_999, body);
      expect(res.status).toBe(400);
      expect((await res.json<{ error: string }>()).error).toBe("invalid_body");
    }
  });
  it("RS2 レコードが無い → 404(履歴の一覧も 404)", async () => {
    const res = await restore(999_999, { version: 1, baseVersion: 1 });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
    expect((await request("/api/records/999999/revisions")).status).toBe(404);
  });
  it("RS3 戻す先の履歴が無い → 404(版が違っても RS3 が先)", async () => {
    const { moduleId } = await addModule("rs3");
    const { id } = await create(moduleId, { title: "a", vals: {} });
    expect((await restore(id, { version: 2, baseVersion: 1 })).status).toBe(
      404,
    );
    expect((await restore(id, { version: 2, baseVersion: 9 })).status).toBe(
      404,
    );
  });
  it("RS4 版が違う → 409(書かない)", async () => {
    const { moduleId } = await addModule("rs4");
    const { id } = await create(moduleId, { title: "a", vals: {} });
    await update(id, { title: "b", baseVersion: 1 });
    const res = await restore(id, { version: 1, baseVersion: 1 });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "version_conflict" });
    expect((await revisions(id)).version).toBe(2);
  });
  it("RS5 戻す → 200・その履歴の内容(タグ・関連・補足を含む)・version + 1・履歴 restore・検索用の文字列", async () => {
    const { moduleId, fieldIds } = await addModule("rs5", ["memo"]);
    const target = await addModule("rs5_target");
    const link = await addField(moduleId, {
      name: "link",
      type: "relation",
      config: { targetModuleId: target.moduleId, multiple: true },
    });
    const kind = await addField(moduleId, {
      name: "kind",
      type: "enum",
      config: { multiple: false },
      options: ["A", "B"],
    });
    const optionA = (await moduleDef(moduleId)).fields.find(
      (f) => f.id === kind,
    )?.options[0]?.id;
    const t1 = await create(target.moduleId, { title: "指す先1", vals: {} });
    const t2 = await create(target.moduleId, { title: "指す先2", vals: {} });
    const [m, k, l] = [String(fieldIds.memo), String(kind), String(link)];
    const v1 = {
      title: "はじめのたいとる",
      body: "本文1",
      vals: { [m]: "メモ1", [k]: optionA },
      notes: { [m]: "補足1" },
      tags: ["甲", "乙"],
      refs: { [l]: [t1.id, t2.id] },
    };
    const { id } = await create(moduleId, v1);
    await update(id, {
      title: "つぎのたいとる",
      vals: { [m]: "メモ2" },
      tags: ["丙"],
      refs: { [l]: [t2.id] },
      baseVersion: 1,
    });

    const res = await restore(id, { version: 1, baseVersion: 2 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id, version: 3 });
    const rec = await (
      await request(`/api/records/${id}`)
    ).json<Record<string, unknown>>();
    expect(rec).toMatchObject({
      title: v1.title,
      body: v1.body,
      vals: v1.vals,
      notes: v1.notes,
      tags: [{ name: "甲" }, { name: "乙" }],
      refs: [
        { fieldId: link, recordId: t1.id },
        { fieldId: link, recordId: t2.id },
      ],
      version: 3,
    });
    const list = await revisions(id);
    expect(list.revisions.map((r) => [r.version, r.action, r.via])).toEqual([
      [1, "create", "screen"],
      [2, "update", "screen"],
      [3, "restore", "screen"],
    ]);
    expect(list.revisions[2]?.snapshot).toEqual(list.revisions[0]?.snapshot);
    const found = await (
      await request(`/api/search?q=${encodeURIComponent("はじめのたいとる")}`)
    ).json<{ records: { id: number }[] }>();
    expect(found.records.map((r) => r.id)).toEqual([id]);
    const old = await (
      await request(`/api/search?q=${encodeURIComponent("つぎのたいとる")}`)
    ).json<{ records: { id: number }[] }>();
    expect(old.records).toEqual([]);
  });
  it("RS5 消したレコードを戻す(履歴の一覧も読める)→ deleted_at を外し、一覧・詳細・検索に戻る", async () => {
    const { moduleId } = await addModule("rs5_deleted");
    const { id } = await create(moduleId, {
      title: "けしたれこーど",
      vals: {},
    });
    const base = await deleteRecord(id);
    expect((await request(`/api/records/${id}`)).status).toBe(404);
    const list = await revisions(id);
    expect(list).toMatchObject({
      recordId: id,
      moduleId,
      version: base,
      deleted: true,
    });

    const res = await restore(id, { version: 1, baseVersion: base });
    expect(res.status).toBe(200);
    expect((await request(`/api/records/${id}`)).status).toBe(200);
    expect((await revisions(id)).deleted).toBe(false);
    const rows = await (
      await request(`/api/modules/${moduleId}/records`)
    ).json<{ records: { id: number }[] }>();
    expect(rows.records.map((r) => r.id)).toEqual([id]);
    const found = await (
      await request(`/api/search?q=${encodeURIComponent("けしたれこーど")}`)
    ).json<{ records: { id: number }[] }>();
    expect(found.records.map((r) => r.id)).toEqual([id]);
  });
  it("RS5 廃止・削除したもの(選択肢・フィールド・指す先)もそのまま戻す(値の検査を通さない)", async () => {
    const { moduleId, fieldIds } = await addModule("rs5_archived", ["memo"]);
    const target = await addModule("rs5_archived_target");
    const link = await addField(moduleId, {
      name: "link",
      type: "relation",
      config: { targetModuleId: target.moduleId, multiple: false },
    });
    const kind = await addField(moduleId, {
      name: "kind",
      type: "enum",
      config: { multiple: false },
      options: ["A"],
    });
    const optionA = Number(
      (await moduleDef(moduleId)).fields.find((f) => f.id === kind)?.options[0]
        ?.id,
    );
    const t1 = await create(target.moduleId, { title: "指す先", vals: {} });
    const [m, k, l] = [String(fieldIds.memo), String(kind), String(link)];
    const { id } = await create(moduleId, {
      title: "a",
      vals: { [m]: "x", [k]: optionA },
      refs: { [l]: [t1.id] },
    });
    await update(id, { title: "b", baseVersion: 1 });
    expect(
      (
        await request(
          `/api/options/${optionA}`,
          json("PATCH", { archived: true }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(
          `/api/fields/${fieldIds.memo}`,
          json("PATCH", { archived: true }),
        )
      ).status,
    ).toBe(200);
    await deleteRecord(t1.id);

    expect((await restore(id, { version: 1, baseVersion: 2 })).status).toBe(
      200,
    );
    const rec = await (
      await request(`/api/records/${id}`)
    ).json<{ vals: unknown; refs: unknown }>();
    expect(rec.vals).toEqual({ [m]: "x", [k]: optionA });
    expect(rec.refs).toEqual([
      {
        fieldId: link,
        recordId: t1.id,
        moduleId: target.moduleId,
        title: "指す先",
        deleted: true,
        vals: {},
      },
    ]);
  });
  it("RS5 今の版に戻しても新しい version になる(履歴を巻き戻さない = §2 の 11)", async () => {
    const { moduleId } = await addModule("rs5_latest");
    const { id } = await create(moduleId, { title: "a", vals: {} });
    expect(
      await (await restore(id, { version: 1, baseVersion: 1 })).json(),
    ).toEqual({ id, version: 2 });
  });
});
