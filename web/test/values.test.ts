// テーブル VL(値の検査)と、テーブル RW の notes・タグ・関連の分(データモデル §2.2・§2.3)。準備は全部 API で行う
import { beforeEach, describe, expect, it } from "vitest";
import { must } from "../shared/must";
import {
  addField,
  addModule,
  json,
  moduleDef,
  request,
  serveTestCerts,
} from "./helpers";
import { query } from "./db";

beforeEach(() => serveTestCerts());

type Detail = { fieldIds: string[]; tags: string[] };
const create = (moduleId: number, body: object) =>
  request(
    `/api/modules/${moduleId}/records`,
    json("POST", { title: "t", vals: {}, ...body }),
  );
const get = async (id: number) =>
  (await request(`/api/records/${id}`)).json<{
    vals: Record<string, unknown>;
    notes: Record<string, string>;
    tags: { id: number; name: string }[];
    refs: {
      fieldId: number;
      recordId: number;
      title: string;
      deleted: boolean;
    }[];
    referencedBy: {
      fieldId: number;
      recordId: number;
      moduleId: number;
      title: string;
    }[];
    version: number;
  }>();

/** 値 1 つを書いてみて、通れば 201、断れば invalid_value の fieldIds を返す */
async function tryValue(moduleId: number, fieldId: number, value: unknown) {
  const res = await create(moduleId, { vals: { [fieldId]: value } });
  if (res.status === 201) return "ok";
  const b = await res.json<{ error: string; detail: Detail }>();
  expect(b.error).toBe("invalid_value");
  expect(b.detail.fieldIds).toEqual([String(fieldId)]);
  return "invalid";
}

describe("テーブル VL vals", () => {
  it("VL1 text は 10,000 文字まで通す / VL2 文字列でない・10,001 文字は断る", async () => {
    const { moduleId, fieldIds } = await addModule("vl_text", ["memo"]);
    const memo = must(fieldIds.memo, "足した");
    expect(await tryValue(moduleId, memo, "あ".repeat(10_000))).toBe("ok");
    expect(await tryValue(moduleId, memo, "あ".repeat(10_001))).toBe("invalid");
    expect(await tryValue(moduleId, memo, 1)).toBe("invalid");
    expect(await tryValue(moduleId, memo, [])).toBe("invalid"); // 空の配列でキーを消すのは複数の enum だけ
    // 空白だけの文字(空の文字を含む)は未記入 = キーを消す(画面と同じ規則)
    const res = await create(moduleId, { vals: { [memo]: "  " } });
    expect((await get((await res.json<{ id: number }>()).id)).vals).toEqual({});
  });
  it("VL3 integer は JSON の整数を通す / VL4 小数・文字列・真偽値・範囲の外は断る", async () => {
    const { moduleId } = await addModule("vl_int");
    const f = await addField(moduleId, { name: "n", type: "integer" });
    for (const v of [0, -3, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER])
      expect(await tryValue(moduleId, f, v), String(v)).toBe("ok");
    for (const v of [
      1.5,
      "3",
      true,
      {},
      Number.MAX_SAFE_INTEGER + 1,
      -Number.MAX_SAFE_INTEGER - 1,
    ])
      expect(await tryValue(moduleId, f, v), String(v)).toBe("invalid");
  });
  it("VL5 rating は 1〜5 を通す / VL6 0・6・小数・文字列は断る", async () => {
    const { moduleId } = await addModule("vl_rating");
    const f = await addField(moduleId, { name: "r", type: "rating" });
    for (const v of [1, 5])
      expect(await tryValue(moduleId, f, v), String(v)).toBe("ok");
    for (const v of [0, 6, -1, 2.5, "3", true])
      expect(await tryValue(moduleId, f, v), String(v)).toBe("invalid");
  });
  it("VL7 tristate は yes・no・unknown を通す / VL8 ほかは断る", async () => {
    const { moduleId } = await addModule("vl_tri");
    const f = await addField(moduleId, { name: "s", type: "tristate" });
    for (const v of ["yes", "no", "unknown"])
      expect(await tryValue(moduleId, f, v), v).toBe("ok");
    for (const v of ["YES", true, 1])
      expect(await tryValue(moduleId, f, v), String(v)).toBe("invalid");
  });
  it("VL9 enum(1 つ)はそのフィールドの選択肢の id を通す / VL10 配列・ほかのフィールドの選択肢・無い id は断る", async () => {
    const { moduleId } = await addModule("vl_enum");
    const f = await addField(moduleId, {
      name: "kind",
      type: "enum",
      config: { multiple: false },
      options: ["A", "B"],
    });
    const g = await addField(moduleId, {
      name: "other",
      type: "enum",
      config: { multiple: false },
      options: ["X"],
    });
    const def = await moduleDef(moduleId);
    const a = must(def.fields.find((y) => y.id === f)?.options[0], "選択肢 A");
    const x = must(def.fields.find((y) => y.id === g)?.options[0], "選択肢 X");
    expect(await tryValue(moduleId, f, a.id)).toBe("ok");
    for (const v of [[a.id], [], x.id, 999_999, "A"])
      expect(await tryValue(moduleId, f, v), JSON.stringify(v)).toBe("invalid");
  });
  it("VL11 enum(複数)は選択肢の id の配列を通し、空の配列はキーを消す / VL12 配列でない・重なり・101 個・ほかの選択肢は断る", async () => {
    const { moduleId } = await addModule("vl_multi");
    const labels = Array.from({ length: 100 }, (_, i) => `o${i}`);
    const f = await addField(moduleId, {
      name: "tech",
      type: "enum",
      config: { multiple: true },
      options: labels,
    });
    const ids = (
      (await moduleDef(moduleId)).fields.find((x) => x.id === f)?.options ?? []
    ).map((o) => o.id);
    expect(await tryValue(moduleId, f, ids)).toBe("ok");
    const res = await create(moduleId, { vals: { [f]: [] } });
    expect((await get((await res.json<{ id: number }>()).id)).vals).toEqual({});
    for (const v of [ids[0], [ids[0], ids[0]], [...ids, 999_999], [999_999]])
      expect(
        await tryValue(moduleId, f, v),
        JSON.stringify(v).slice(0, 30),
      ).toBe("invalid");
  });
  it("VL13 relation のフィールドに vals で値を入れると断る", async () => {
    const { moduleId } = await addModule("vl_relv");
    const f = await addField(moduleId, {
      name: "link",
      type: "relation",
      config: { targetModuleId: moduleId, multiple: false },
    });
    for (const v of [1, null, []])
      expect(await tryValue(moduleId, f, v), JSON.stringify(v)).toBe("invalid"); // 置き場の検査は空より先
  });
});

describe("テーブル VL refs", () => {
  it("VL14 関連(1 つ)は指す先のモジュールのレコードを 0〜1 個通す(消したものを含む)。詳細に題と一緒に出て、指される側にも出る", async () => {
    const { moduleId: target } = await addModule("vl_ref_t");
    const { moduleId } = await addModule("vl_ref_s");
    const f = await addField(moduleId, {
      name: "place",
      type: "relation",
      config: { targetModuleId: target, multiple: false },
    });
    const t1 = (
      await (await create(target, { title: "上野" })).json<{ id: number }>()
    ).id;
    const res = await create(moduleId, { title: "元", refs: { [f]: [t1] } });
    expect(res.status).toBe(201);
    const src = (await res.json<{ id: number }>()).id;
    expect((await get(src)).refs).toEqual([
      {
        fieldId: f,
        recordId: t1,
        moduleId: target,
        title: "上野",
        deleted: false,
        vals: {},
      },
    ]);
    expect((await get(t1)).referencedBy).toEqual([
      { fieldId: f, recordId: src, moduleId, title: "元", vals: {} },
    ]);
    expect((await create(moduleId, { refs: { [f]: [] } })).status).toBe(201);
    // 消した指す先も実在として通す
    expect(
      (await request(`/api/records/${t1}`, json("DELETE", { baseVersion: 1 })))
        .status,
    ).toBe(200);
    expect((await create(moduleId, { refs: { [f]: [t1] } })).status).toBe(201);
    expect((await get(src)).refs[0]?.deleted).toBe(true);
  });
  // 指す先のレコードを 101 件作るので遅い(既定の 20 秒を超えうる)
  it(
    "VL15 関連(複数)は 0〜100 個で重ならなければ通す / VL16 ほかのモジュール・無い id・個数・重なりは断る",
    { timeout: 120_000 },
    async () => {
      const { moduleId: target } = await addModule("vl_refm_t");
      const { moduleId: other } = await addModule("vl_refm_o");
      const { moduleId } = await addModule("vl_refm_s");
      const many = await addField(moduleId, {
        name: "many",
        type: "relation",
        config: { targetModuleId: target, multiple: true },
      });
      const one = await addField(moduleId, {
        name: "one",
        type: "relation",
        config: { targetModuleId: target, multiple: false },
      });
      const targets: number[] = [];
      for (let i = 0; i < 101; i++)
        targets.push(
          (await (await create(target, {})).json<{ id: number }>()).id,
        );
      const [t1, t2] = [must(targets[0], "1"), must(targets[1], "2")];
      const o1 = (await (await create(other, {})).json<{ id: number }>()).id;
      expect(
        (await create(moduleId, { refs: { [many]: targets.slice(0, 100) } }))
          .status,
      ).toBe(201); // 100 個(境界)
      for (const [fid, v] of [
        [many, [o1]],
        [many, [999_999]],
        [many, [t1, t1]],
        [one, [t1, t2]],
        [many, targets], // 101 個(全部指す先のモジュールのレコード)
      ] as const) {
        const r = await create(moduleId, { refs: { [fid]: v } });
        expect(r.status, JSON.stringify(v).slice(0, 30)).toBe(400);
        expect((await r.json<{ detail: Detail }>()).detail.fieldIds).toEqual([
          String(fid),
        ]);
      }
    },
  );
  it("VL17 relation でないフィールドに refs を入れると断る", async () => {
    const { moduleId, fieldIds } = await addModule("vl_ref_text", ["memo"]);
    const r = await create(moduleId, { refs: { [`${fieldIds.memo}`]: [] } });
    expect(r.status).toBe(400);
    expect((await r.json<{ detail: Detail }>()).detail.fieldIds).toEqual([
      String(fieldIds.memo),
    ]);
  });
});

describe("テーブル VL notes とタグ", () => {
  it("VL18 補足は 2,000 文字までの文字を通し、空の文字と null はキーを消す / VL19 文字列でない・2,001 文字は断る", async () => {
    const { moduleId, fieldIds } = await addModule("vl_note", ["a", "b", "c"]);
    const res = await create(moduleId, {
      notes: {
        [`${fieldIds.a}`]: "ね".repeat(2_000),
        [`${fieldIds.b}`]: "",
        [`${fieldIds.c}`]: null,
      },
    });
    expect((await get((await res.json<{ id: number }>()).id)).notes).toEqual({
      [`${fieldIds.a}`]: "ね".repeat(2_000),
    });
    for (const v of ["ね".repeat(2_001), 1]) {
      const r = await create(moduleId, { notes: { [`${fieldIds.a}`]: v } });
      expect((await r.json<{ detail: Detail }>()).detail.fieldIds).toEqual([
        String(fieldIds.a),
      ]);
    }
  });
  it("VL20 タグは前後の空白を除き、同じ名前をまとめ、無い名前は行を作る。直すと置き換わる", async () => {
    const { moduleId } = await addModule("vl_tag");
    const res = await create(moduleId, {
      tags: [
        " サウナ ",
        "サウナ",
        "t".repeat(100),
        ...Array.from({ length: 47 }, (_, i) => `x${i}`),
      ],
    });
    expect(res.status).toBe(201);
    const { id } = await res.json<{ id: number }>();
    const tags = (await get(id)).tags.map((x) => x.name);
    expect(tags).toHaveLength(49);
    expect(tags).toContain("サウナ");
    const put = await request(
      `/api/records/${id}`,
      json("PUT", {
        title: "t",
        body: "",
        vals: {},
        notes: {},
        tags: ["水風呂"],
        refs: {},
        baseVersion: 1,
      }),
    );
    expect(put.status).toBe(200);
    expect((await get(id)).tags.map((x) => x.name)).toEqual(["水風呂"]);
    expect(
      await query("SELECT count(*) AS n FROM tag WHERE name = 'サウナ'"),
    ).toEqual([{ n: 1 }]); // タグの行は消さない(§2 の 3)
  });
  it("VL21 空・カンマ・101 文字・51 個のタグは断り、断ったタグを detail で返す", async () => {
    const { moduleId } = await addModule("vl_tag_bad");
    for (const bad of ["  ", "a,b", "x".repeat(101)]) {
      const r = await create(moduleId, { tags: ["ok", bad, bad] }); // 同じ文字は detail に 1 つ
      expect(r.status).toBe(400);
      expect((await r.json<{ detail: Detail }>()).detail).toEqual({
        fieldIds: [],
        tags: [bad],
      });
    }
    const fifty = Array.from({ length: 50 }, (_, i) => `y${i}`);
    expect((await create(moduleId, { tags: [...fifty, "y0"] })).status).toBe(
      201,
    ); // 重ねを除けば 50 個
    const r = await create(moduleId, {
      tags: [...fifty, "y0", " y50 ", " y50 ", "a,b"],
    });
    expect(r.status).toBe(400);
    expect((await r.json<{ detail: Detail }>()).detail).toEqual({
      fieldIds: [],
      tags: [" y50 ", "a,b"],
    }); // 送った文字のまま・送った順
  });
  it("RW1 tags と refs の生の配列は 1,000 個まで(重ねを除く前)。1,001 個は invalid_body", async () => {
    const { moduleId } = await addModule("rw1_raw");
    const f = await addField(moduleId, {
      name: "to",
      type: "relation",
      config: { targetModuleId: moduleId, multiple: true },
    });
    expect(
      (
        await create(moduleId, {
          tags: Array.from({ length: 1_000 }, () => "x"),
        })
      ).status,
    ).toBe(201);
    const tooMany = await create(moduleId, {
      tags: Array.from({ length: 1_001 }, () => "x"),
    });
    expect([
      tooMany.status,
      (await tooMany.json<{ error: string }>()).error,
    ]).toEqual([400, "invalid_body"]);
    const thousand = await create(moduleId, {
      refs: { [f]: Array.from({ length: 1_000 }, () => 1) },
    });
    expect([
      thousand.status,
      (await thousand.json<{ error: string }>()).error,
    ]).toEqual([400, "invalid_value"]); // 形は通り、VL16 で断る
    const refs = await create(moduleId, {
      refs: { [f]: Array.from({ length: 1_001 }, () => 1) },
    });
    expect([refs.status, (await refs.json<{ error: string }>()).error]).toEqual(
      [400, "invalid_body"],
    );
  });
});

describe("テーブル RW のスライス 1 の分", () => {
  it("RW4 notes と refs のキーも見る(知らないフィールド → unknown_field。detail のフィールドに型と選択肢が付く)", async () => {
    const { moduleId } = await addModule("rw_s1");
    await addField(moduleId, {
      name: "kind",
      type: "enum",
      config: { multiple: false },
      options: ["A"],
    });
    for (const body of [{ notes: { 999999: "x" } }, { refs: { 999999: [] } }]) {
      const r = await create(moduleId, body);
      const b = await r.json<{
        error: string;
        detail: {
          unknown: string[];
          fields: {
            name: string;
            type: string;
            options: { label: string }[];
          }[];
        };
      }>();
      expect(b.error).toBe("unknown_field");
      expect(b.detail.unknown).toEqual(["999999"]);
      expect(b.detail.fields[0]).toMatchObject({
        name: "kind",
        type: "enum",
        options: [{ label: "A" }],
      });
    }
  });
  it("RW7 直すは全部を置き換え、履歴の snapshot にタグの id と関連が入る", async () => {
    const { moduleId: target } = await addModule("rw_s1_t");
    const { moduleId } = await addModule("rw_s1_s");
    const f = await addField(moduleId, {
      name: "to",
      type: "relation",
      config: { targetModuleId: target, multiple: true },
    });
    const t1 = (await (await create(target, {})).json<{ id: number }>()).id;
    const { id } = await (
      await create(moduleId, {
        tags: ["a"],
        refs: { [f]: [t1] },
        notes: { [f]: "出所" },
      })
    ).json<{ id: number }>();
    const rev = must(
      (
        await query(
          "SELECT snapshot FROM record_revision WHERE record_id = ? AND version = 1",
          id,
        )
      )[0],
      "履歴 1",
    );
    expect(JSON.parse(String(rev.snapshot))).toMatchObject({
      notes: { [f]: "出所" },
      refs: [{ fieldId: f, targetRecordId: t1 }],
    });
    expect(
      (JSON.parse(String(rev.snapshot)) as { tagIds: number[] }).tagIds,
    ).toHaveLength(1);
    const put = await request(
      `/api/records/${id}`,
      json("PUT", {
        title: "t",
        body: "",
        vals: {},
        notes: {},
        tags: [],
        refs: {},
        baseVersion: 1,
      }),
    );
    expect(put.status).toBe(200);
    const after = await get(id);
    expect([after.tags, after.refs, after.notes]).toEqual([[], [], {}]);
  });
});

describe("テーブル DF のうち共通の段の分(フィールドを作る)", () => {
  it("関連の指す先のモジュールが無い・ほかのモジュールのブロックは 400 invalid_value / 選択肢のラベルが重なると 409", async () => {
    const { moduleId } = await addModule("df_s1");
    const bad = await request(
      `/api/modules/${moduleId}/fields`,
      json("POST", {
        name: "r",
        label: "r",
        type: "relation",
        config: { targetModuleId: 999_999, multiple: false },
      }),
    );
    expect([bad.status, (await bad.json<{ error: string }>()).error]).toEqual([
      400,
      "invalid_value",
    ]);
    const blk = await request(
      `/api/modules/${moduleId}/fields`,
      json("POST", { name: "b", label: "b", type: "text", blockId: 999_999 }),
    );
    expect(blk.status).toBe(400);
    const dup = await request(
      `/api/modules/${moduleId}/fields`,
      json("POST", {
        name: "e",
        label: "e",
        type: "enum",
        config: { multiple: false },
        options: ["A", "A"],
      }),
    );
    expect(dup.status).toBe(409);
    const cfg = await request(
      `/api/modules/${moduleId}/fields`,
      json("POST", { name: "c", label: "c", type: "enum" }),
    );
    expect(cfg.status).toBe(400); // config が無い = 契約に合わない
    // DF3 は DF4 より先(選択肢のラベルが重なり、ブロックも無い → 409)
    const both = await request(
      `/api/modules/${moduleId}/fields`,
      json("POST", {
        name: "d",
        label: "d",
        type: "enum",
        config: { multiple: false },
        options: ["A", "A"],
        blockId: 999_999,
      }),
    );
    expect(both.status).toBe(409);
  });
  it("モジュールのレコードの一覧は、一覧の列に出すための vals を含む(VS3 の API の分。画面の分は線 1B)", async () => {
    const { moduleId, fieldIds } = await addModule("vs3_list", ["area"]);
    await create(moduleId, { vals: { [`${fieldIds.area}`]: "上野" } });
    const { records } = await (
      await request(`/api/modules/${moduleId}/records`)
    ).json<{ records: { vals: object }[] }>();
    expect(records[0]?.vals).toEqual({ [`${fieldIds.area}`]: "上野" });
  });
});
