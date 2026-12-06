# web/ の実装の規約

正本: `../docs/仕様/要求.md`・`../docs/設計/基盤.md`・`../docs/設計/データモデル.md`。内部設計の文書は書かない(`../docs/進め方.md` §4)。ここに置くのは、機械で守れない書き方の規約と、どの検査が何を止めるかの一覧だけ。

## 検査のコマンド(完了の前に全部走らせる)
- `npm test` = 依存の向きと画面の lint の見本(`scripts/check-lint-boundaries.mjs`)→ 表の行の検査(`scripts/check-table-rows.mjs`。データモデルの表の行は結合テストか E2E、見た目.md の画面の表の行は画面の単体テスト(DOM の要る表 LP・LM・RX・PK は E2E)の題に番号が出るか)→ 見た目のずれの検査(`scripts/check-look.mjs`。色の直書き・字と角の段・波の数・操作の決まりの外の言葉)→ Worker の結合テスト(`test/`)→ 画面の単体テスト(`src/**/*.test.ts`)→ スクリプトのテスト(`scripts/**/*.test.ts`。Node で走らせる)
- `npm run typecheck`(`tsc -b`)・`npm run lint`(`oxlint --deny-warnings`)
- `npm run e2e`(Playwright の WebKit・390px。初回は `npm run dev:setup`。開発サーバーが動いていれば使う。別のポートは `DEV_PORT=5193` など。ほかのアプリの開発サーバーが 5173・5183 を使っていることがあり、そのポートで流すとそのアプリを叩いて全部落ちるので、`ss -ltn` で空きを見てから)。WebKit が無ければ `npx playwright install webkit`(取得先 `cdn.playwright.dev` を環境のネットワークで許す)

## どの誤りをどこで止めるか(intra-deliver-portfolio の「規則 → 止める検査」を写した)
| 誤り | 止める所 |
|---|---|
| 型・null の扱い・契約と呼び手の食い違い | `tsc -b`(画面は契約を型で読む) |
| 置き場と依存の向き(SQL・DO・バケットに触れる所・画面が zod を値で読む) | oxlint の `no-restricted-*`(見本で自己証明 = `check-lint-boundaries.mjs`) |
| 業務の規則(デシジョン表の行) | Worker の結合テストで表の各行を通す。行の抜けは `check-table-rows.mjs`(まだの行 = `scripts/pending-rows.txt`) |
| 画面の規則(見た目.md の画面の表の行) | 規則を `src/lib/` の関数に置き、単体テストで各行を通す(DOM の要る表は E2E)。行の抜けは同じ `check-table-rows.mjs` |
| 見た目のずれ(色の直書き・字と角の段の外・波が 2 つ・決まりの外の言葉・AddButton の外の「追加」) | `scripts/check-look.mjs`(見本で自己証明) |
| 見た目のずれ(押す所が 44×44 未満・決めた種類の外のボタン・横のはみ出し) | E2E の `e2e/look.spec.ts`(画面を作るたびに足す。ボタンは `data-variant` に種類を書く) |
| HTML の文字列を DOM に入れる(`dangerouslySetInnerHTML`) | oxlint の `react/no-danger`(見本で自己証明) |
| 契約の形を変えた後のバージョンの上げ忘れ・呼んでいない鍵 | `test/contracts.test.ts` |
| SQL の文の誤り | `test/statements.test.ts`(全部の文に EXPLAIN) |
| 画面の振る舞い・値を黙って失う画面の流れ | E2E(WebKit 390px) |
| 秘密の値 | gitleaks(CI の `secrets` の仕事。手元ではコミットの前にも) |
| 名前・コメント・責務の置き方・場合の抜け・時間差・検査を黙って外す(disable・ts-ignore・skip・only) | レビュー(/code-review・codex。いつ機械に上げるかは `~/.claude/ops/review-ops.md`) |

## 開発
- 初回: `npm run dev:setup`(手元の運用のバケットに今の DO の行の無い取り込みファイルを置く = 基盤 §3)。手元の DO を作り直すときは `.wrangler/state/v3/do/` を消してから走らせ直す。
- `npm run dev` → http://127.0.0.1:5173 。開発用のログイン(`dev/access-plugin.ts`)が `/api/*`・`/mcp` に自前の鍵で署名した証明を付け、Worker は本番と同じ検証を通す(本番のビルドには入らない)。

## 出す
- GitHub Actions の `deploy`(`.github/workflows/deploy.yml`。手で起こす。既定は main の先を出す。Access の値は前に出した Worker の secret を引き継ぐ)。この仕事はテストも CI の結果も見ないので、出す前に、出す SHA の CI(secrets・test・e2e)が緑かを `gh run list` で確かめる。CI が緑の main は、利用者の許可を待たずに出す(2026-12-06 利用者の指示)。出したら MCP か API で動くことを確かめ、報告に書く。
- `npm run deploy`(ビルド → `wrangler deploy --secrets-file .prod.secrets.json`)は予備。`.prod.secrets.json` は git の外に置く本番の値(`ACCESS_TEAM_DOMAIN`・`ACCESS_AUD`)。このリポジトリは公開なので、個人の情報と運用の値(アカウント・ドメイン・Access の値・利用者のメール)をコミットしない。

## API を足す・変える
- 契約(`shared/contracts/index.ts`)に鍵を足してから、`worker/routes/` に `route(鍵, ハンドラー)` を書き、`worker/app.ts` の束ねに並びを足す。パスとメソッドは鍵から作るので、ルーターに書かない。
- ハンドラーは `ok(値)` か断り(`t.refuse(コード)` か `refuse(コード, detail)`)を返す。状態の番号は `shared/errors.ts` の目録だけが決める。新しい誤りのコードは目録に足す。
- 契約の形を変えると `test/contracts.test.ts` が落ちて `CONTRACT_VERSION` に入れる値を出す。全部の JSON の鍵を同じテストで 1 回呼ぶ(呼んでいない鍵があれば落ちる)。
- 画面は契約を型だけ読む(`import type`)。API を呼ぶのは `src/lib/api.ts` の `api(鍵, …)` だけ。パスは `shared/contracts/paths.ts` の `pathOf`。

## Worker の SQL
- SQL を書くのは `worker/db/` だけ。層の関数は `read(文, 行の schema, 束ねる値)`・`write(文, 束ねる値)` で定義する(文は定数)。流すのは tx の包み(`transact`・`transactOk`)のハンドル `t` だけ。
- 1 つの API の DB の仕事は tx 1 回: 入力を読む → tx → 応答(受け付けが user を引く tx は別に 1 回。`worker/auth.ts`)。MCP のツールは中で API を呼ぶので、呼んだ API の数だけ tx がある。callback は同期で「読む → 判定 → 書く」。断りは読みで判定し、制約は最後の守り(当たれば 500)。
- レコードを作る・直す処理は `worker/services/records.ts` の `writeRecord` だけを通す(値の検査を 1 か所に保つ = データモデル §2 の 7)。消す・戻す・タグの統合と削除(`retagRecord`)も含め、record の行を書いた後は同じファイルの `finishWrite` を通す(履歴・検索用の文字列を 1 か所に保つ = §2 の 10・13。戻すとタグの書き直しは値の検査を通さない = §2.5・テーブル TG)。
- `test/statements.test.ts` が層の全部の文に `EXPLAIN` を掛ける。

## テスト
- 画面が応答から作る規則(見た目.md の画面の表)は、`src/lib/` の計算だけの関数にして `src/**/*.test.ts` で通す(DOM を使わない)。部品はその関数を呼ぶだけにする。
- 業務の規則は Worker の結合テスト(`test/`)で API を通して守る。準備も API で行い、テーブルを直に読むのは API で見えない値(履歴の行・検索用の表)だけ(`test/db.ts`)。
- デシジョン表の行は、テストの題に行の番号をそのまま書く(`EN3`・`RW3`)。
- DO の RPC の誤りは `await` して受ける(`expect(...).rejects` に渡すと受けきれない)。
