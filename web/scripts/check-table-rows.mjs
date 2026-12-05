// デシジョン表の行の検査(npm test の 2 つ目のステップ): 表の行の番号(EN1・RW3・LV2 など)が、テストの題に少なくとも 1 回出るかを見る。表の各行をテストで少なくとも 1 回通すため。
// 表と、行を数えるテストの置き場(kakeibo の check-table-rows と同じ分け方):
// - docs/設計/データモデル.md(業務の規則)= Worker の結合テスト(test/)と E2E(e2e/)
// - docs/仕様/見た目.md(画面の規則)= 画面の単体テスト(src/**/*.test.ts)。DOM を通さないと確かめられない表(E2E_TABLES)だけ E2E
// 共通の段が表を足し、線がまだ作っていない行は scripts/pending-rows.txt に置き、テストのファイルには it の todo か test の fixme で置く
// (落とさず、残りを数えて出す。線はテストを書いたら一覧から消す = docs/進め方.md §1.1。一覧の差分はレビューが見る)。
// 飛ばしたテスト(todo・fixme・skip)の題は、一覧にある行のほかはテストに数えない
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const MODEL_DOC = readFileSync(
  join(root, "../docs/設計/データモデル.md"),
  "utf8",
);
const LOOK_DOC = readFileSync(join(root, "../docs/仕様/見た目.md"), "utf8");
/** 見た目.md の表のうち E2E で通すもの = 見出しの括弧の終わりに「。E2E」と書いた表(### 表 LP …(…。E2E)) */
const E2E_TABLES = new Set(
  [...LOOK_DOC.matchAll(/^### 表 ([A-Z]{2,3}) .*。E2E\)\s*$/gm)].map(
    (m) => m[1],
  ),
);

const rowsOf = (doc) =>
  [...doc.matchAll(/^\| ([A-Z]{2,3}\d+) \|/gm)].map((m) => m[1]);
const model = rowsOf(MODEL_DOC);
const look = rowsOf(LOOK_DOC);
if (model.length === 0 || look.length === 0 || E2E_TABLES.size === 0)
  throw new Error("表の行か E2E の表の印が見つからない(文書の形が変わった?)");
const twice = model.filter((r) => look.includes(r));
if (twice.length > 0)
  throw new Error(`データモデルと見た目で同じ番号の行: ${twice.join(" ")}`);
const rows = [...model, ...look];

/** dir の下のテストのファイル(.test.ts・.spec.ts)の中身 */
const textOf = (dir) =>
  readdirSync(join(root, dir), { recursive: true })
    .map((f) => join(root, dir, String(f)))
    .filter((f) => /\.(test|spec)\.ts$/.test(f))
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");

// テストの題(it・test・describe の呼び出しの最初の文字の引数)だけを見る(コメントに番号を書いても数えない。整形で題が次の行に折り返っても読む)。
// 飛ばしたテスト(.todo・.fixme・.skip)の題は数えない
const CALL =
  /\b(?:it|test|describe)((?:\.\w+)*)(?:\.each\([^)]*\))?\(\s*(['"`])((?:\\.|(?!\2)[\s\S])*)\2/g;
const titlesOf = (text) =>
  [...text.matchAll(CALL)]
    .filter((m) => !/\.(?:todo|fixme|skip)\b/.test(m[1]))
    .map((m) => m[3]);
const worker = textOf("test");
const e2e = textOf("e2e");
/** 行を数えるテストの題(データモデル = 結合テストと E2E・見た目の E2E の表 = E2E・ほかの見た目の表 = 画面の単体テスト) */
const titles = {
  model: titlesOf(`${worker}\n${e2e}`),
  e2e: titlesOf(e2e),
  unit: titlesOf(textOf("src")),
};
const titlesFor = (row) =>
  model.includes(row)
    ? titles.model
    : E2E_TABLES.has(row.replace(/\d+$/, ""))
      ? titles.e2e
      : titles.unit;

const pending = new Set(
  readFileSync(join(root, "scripts/pending-rows.txt"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean),
);
const has = (r) => titlesFor(r).some((t) => new RegExp(`\\b${r}\\b`).test(t));
const missing = rows.filter((r) => !pending.has(r) && !has(r));
/** まだの行の一覧にあるのに、題がその行の番号で始まるテストがある(書き終えた) */
const finished = [...pending].filter((r) =>
  titlesFor(r).some((t) => t.startsWith(`${r} `)),
);
const unknown = [...pending].filter((r) => !rows.includes(r));
const errors = [
  ...(missing.length > 0
    ? [
        `テストの無い表の行(${missing.length} 件。見た目.md の表は単体テスト、${[...E2E_TABLES].join("・")} は E2E): ${missing.join(" ")}`,
      ]
    : []),
  ...(finished.length > 0
    ? [
        `テストを書いたのに pending-rows.txt に残っている行: ${finished.join(" ")}(一覧から消す)`,
      ]
    : []),
  ...(unknown.length > 0
    ? [`pending-rows.txt にあるが表に無い行: ${unknown.join(" ")}`]
    : []),
];
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    `表の行の検査: ${rows.length} 行のうち ${rows.length - pending.size} 行がテストに出る(まだの行 ${pending.size} 件${pending.size > 0 ? `: ${[...pending].join(" ")}` : ""})`,
  );
}
