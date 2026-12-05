import { describe, expect, it } from "vitest";
import { queryOf, savedListPath } from "./saved-search";
import { savedSearch } from "./saved-search.fixture";

const saved = savedSearch;

describe("queryOf", () => {
  it("モジュールと並びを保存条件から写し、null の並び(= 更新日時)は送らない", () => {
    expect(queryOf(saved({}), 5)).toEqual({
      moduleId: 3,
      condition: { op: "and", children: [] },
      sortDirection: "desc",
      limit: 5,
    });
  });
  it("横断は moduleId を送らず、limit を省ける", () => {
    expect(
      queryOf(
        saved({ moduleId: null, sortField: "title", sortDirection: "asc" }),
      ),
    ).toEqual({
      condition: { op: "and", children: [] },
      sortField: "title",
      sortDirection: "asc",
    });
  });
});

describe("savedListPath", () => {
  it("モジュールの一覧か横断の一覧に ?ss= を付ける", () => {
    expect(savedListPath({ id: 7, moduleId: 3 })).toBe("/m/3?ss=7");
    expect(savedListPath({ id: 7, moduleId: null })).toBe("/all?ss=7");
  });
});
