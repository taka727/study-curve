# #14 Spaced Repetition プラグインからの移行：詳細設計

- Issue：#14 ／ 優先度：P5 ／ 前提：なし（#11 が先に入っていれば、デッキの判定にタグも使う。#10 の「新規」の定義が関わる）

## 1. 目的と完了条件

Spaced Repetition プラグイン（以下 SR）のノート単位の復習を使っていた人が、これまでの予定を Study Curve に引き継げるようにする。

完了条件：

1. コマンド「Spaced Repetition の予定を取り込む」（ID `import-spaced-repetition`）がある
2. 実行すると、frontmatter に `sr-due` があり `study-deck` のないノートを洗い出し、確認のダイアログに、取り込む件数・デッキごとの件数・対象のノートの先頭5件・飛ばす件数（登録済み、日付が読めない）を出す
3. デッキは、フォルダ（#11 が入っていればタグも）から判定する。判定できないノートがあれば、確認の前にデッキを1つ選んでもらう。選ばなければ、そのノートは取り込まない
4. 確認のダイアログで「`sr-*` を残して取り込む」と「`sr-*` を消して取り込む」を選べる
5. 取り込んだノートは、`study-deck` に判定したデッキ、`study-next` に `sr-due` の日付、`study-stage` に `sr-interval` から §4.3 の表で決めたステージ、`study-history` に空のリストが入る。「消して」を選んだノートだけ、同じ書き込みで `sr-due`・`sr-interval`・`sr-ease` が消える
6. 書く時点で `study-deck` が入っていたノート（そのあいだに登録された）は書き換えない
7. 結果の通知に、取り込んだ件数と飛ばした件数が出る。失敗したノートは開発者コンソールに全件出る
8. ほかの frontmatter のキー、タグ（`#review` など）、本文（SR のフラッシュカードの `<!--SR:…-->` を含む）は変えない

## 2. 現状

- 登録は `enrollNote`（`src/studyCurve/studyMutator.ts`）で、ステージ 0・初回日は今日＋ステージ 0 の間隔。既存のステージや予定を引き継ぐ経路はない
- まとめての書き込みは `StudyActions.runBulk`（ノートごとの排他、10 件より多ければ進み具合の通知、1件の失敗で止めない、ほかのまとめての処理と同時に動かない）
- 予定日の読み方は `parseNextDate`（`src/studyCurve/studyIndex.ts`。`YYYY-MM-DD` と時刻付き）
- 確認のダイアログ `ConfirmModal` は、確定のほかに1つだけ選択肢（`alternative`）を出せる。デッキの選択は `DeckSuggestModal`

SR のノートの frontmatter（SR の README と実装による。版で変わりうるので §8）：

```yaml
---
sr-due: 2026-09-25     # 次の復習日。SR は YYYY-MM-DD で書く。古い版は DD-MM-YYYY や「Fri Sep 25 2026」も読む
sr-interval: 14        # 直前の間隔（日）
sr-ease: 250           # 易しさ（既定 250）
tags: [review]         # SR が復習の対象を決めるタグ（設定で変えられる）
---
```

## 3. 方針

- 変換は純粋関数（`src/studyCurve/srImport.ts`）にし、ユニットテストで固める：日付の読み方、間隔からステージ、ノートごとの計画
- ステージは、`sr-interval` 以下で最も大きい間隔のステージにする（今の設定の間隔で）。近いほうに丸めると、長いほうに寄ったときに次の間隔が SR より長くなり、忘れる側に倒れる。短いほうに寄せれば、早めに1回出るだけで済む
- `sr-ease` は使わない。Study Curve は易しさを持たない（`src/studyCurve/schedule.ts` の `nextStage` の方針）
- 書き込みは1件ずつ `processFrontMatter` の中で、そのときのファイルの値から計算し直して書く（確認のダイアログを出してから書くまでに、SR で復習された・登録された、を反映する）。`sr-*` を消すのも同じ書き込みの中で行い、取り込みに成功したノートだけから消す
- 既に `study-*` のあるノートは取り込まない（上書きしない）。上書きの選択肢は作らない
- 履歴は作らない（`study-history: []`）。SR は採点の記録を残していないので、作ると事実でない記録になる

採らなかった方法：

- 設定画面にボタンを置く：1回きりの操作なので、コマンドで足りる
- `sr-ease` でステージを上下させる：基準が作れない（SR の易しさの意味と Study Curve のステージは対応しない）
- SR のフラッシュカード（本文の `<!--SR:…-->`）の取り込み：Study Curve はノート単位なので対応する先がない

## 4. 詳細

### 4.1 変更するファイル

| ファイル | 変更 |
| --- | --- |
| `src/studyCurve/srImport.ts` | 新規。`parseSrDue`、`stageForInterval`、`planSrImport`、`applySrImport` |
| `src/studyCurve/studyMutator.ts` | `importSrNote`（`applySrImport` をファイルに） |
| `src/studyCurve/actions.ts` | `importSr`（まとめての処理と通知） |
| `src/studyCurve/srImportConfirm.ts` | 新規。確認のダイアログの文言（`enrollConfirm.ts` と同じく純粋関数） |
| `src/main.ts` | コマンド `import-spaced-repetition`、洗い出し、デッキの選択、確認 |
| `tests/srImport.test.ts`・`tests/srImportConfirm.test.ts`（新規）・`tests/actions.test.ts` | §6.1 |
| `README.md`・`README.ja.md` | 移行の節、コマンドの表、プライバシーの項（読むもの・書き換えるもの） |

### 4.2 型と関数（TypeScript のシグネチャ）

```ts
// src/studyCurve/srImport.ts
export const FM_SR_DUE = 'sr-due';
export const FM_SR_INTERVAL = 'sr-interval';
export const FM_SR_EASE = 'sr-ease';

/**
 * sr-due を YYYY-MM-DD にする。読めなければ null。
 * 読む形：YYYY-MM-DD（時刻付きも。parseNextDate と同じ）、DD-MM-YYYY、ddd MMM DD YYYY（英語の曜日と月）。
 * YAML の読み方で Date になっていたら、そのローカルの日付
 */
export function parseSrDue(raw: unknown): string | null;

/** sr-interval を日数（1 以上の整数）にする。読めなければ null。"14" のような文字列も読む */
export function parseSrInterval(raw: unknown): number | null;

/**
 * 間隔（日）からステージ。intervals[s] <= days となる最も大きい s。どれにも当たらなければ 0。
 * days が null（読めない）なら 0
 */
export function stageForInterval(days: number | null, intervals: readonly number[]): number;

export type SrSkipReason = 'enrolled' | 'unreadableDue';

export interface SrImportItem {
	filePath: string;
	/** 判定したデッキ。判定できなければ null（呼び出し側で選んだデッキを入れる） */
	deck: string | null;
	nextDate: string;
	stage: number;
}

export interface SrImportPlan {
	items: SrImportItem[];
	skipped: { filePath: string; reason: SrSkipReason }[];
}

/**
 * 洗い出し。frontmatter に sr-due があるノートだけを見る。
 * study-deck があれば 'enrolled'、sr-due が読めなければ 'unreadableDue' で飛ばす
 */
export function planSrImport(
	notes: readonly { filePath: string; frontmatter: Record<string, unknown> }[],
	resolveDeckName: (filePath: string) => string | null,
	intervals: readonly number[],
): SrImportPlan;

export interface SrImportOptions {
	deckName: string;
	intervals: readonly number[];
	/** デッキの試験日（今日より後なら、越える予定日を試験日にする） */
	examDate: string | null;
	today: string;
	removeSr: boolean;
}

/**
 * frontmatter に取り込みを書く（processFrontMatter のコールバックの中で、そのときの値から計算し直す）。
 * 書いたら true。study-deck が入っている、sr-due がない・読めないなら false で fm を変えない
 */
export function applySrImport(fm: Record<string, unknown>, options: SrImportOptions): boolean;
```

```ts
// src/studyCurve/studyMutator.ts
/** 取り込む。書いたら true、書く時点で対象でなければ false（ファイルは書き戻さない。SkipWrite） */
export async function importSrNote(
	app: App, filePath: string, options: SrImportOptions, onWritten?: OnWritten,
): Promise<boolean>;

// src/studyCurve/actions.ts
/** まとめて取り込む。ほかのまとめての処理の最中なら null。結果の通知はここで出す */
async importSr(items: readonly SrImportItem[], removeSr: boolean, today: string): Promise<BulkResult | null>;
```

```ts
// src/studyCurve/srImportConfirm.ts
export interface SrImportConfirmInput {
	plan: SrImportPlan;           // deck が埋まった後
	deckCounts: { deck: string; count: number }[];
	keepLabel: string;            // 確定のボタン
	removeLabel: string;          // 選択肢のボタン
}
export function buildSrImportConfirm(input: SrImportConfirmInput): ConfirmOptions;
```

### 4.3 処理の流れ

変換の規則：

| SR | Study Curve |
| --- | --- |
| `sr-due` | `study-next`（`parseSrDue`）。試験日（今日より後）を越えるなら試験日（登録・採点と同じ前倒し） |
| `sr-interval` | `study-stage`（`stageForInterval`、下の表） |
| `sr-ease` | 使わない |
| （なし） | `study-deck`：判定したデッキ（または選んだデッキ）、`study-history`：`[]`（もとからリストなら残す。`enrollNote` と同じ） |

既定の間隔（`1, 3, 7, 14, 30, 60, 90`）での対応：

| `sr-interval`（日） | ステージ | そのステージの間隔 |
| --- | --- | --- |
| ない・読めない・0 以下 | 0 | 1 |
| 1〜2 | 0 | 1 |
| 3〜6 | 1 | 3 |
| 7〜13 | 2 | 7 |
| 14〜29 | 3 | 14 |
| 30〜59 | 4 | 30 |
| 60〜89 | 5 | 60 |
| 90 以上 | 6 | 90 |

間隔を変えている人は、その間隔で同じ規則（`intervals[s] <= days` となる最も大きい s）。ステージ s のノートを ◯ で採点すると次は `intervals[s+1]` 日後になり、SR の次の間隔（おおむね `interval × ease`）より短いか近い値になる。

コマンドの流れ：

1. `checkCallback`：常に true（対象がなくても実行して知らせる。コマンドが見つからなくならないように）
2. `beginBulk` できない状態（ほかのまとめての処理の最中）なら、今の文言で通知して終わる（`actions.isBulkRunning()`）
3. 洗い出し：`vault.getMarkdownFiles()` の各ファイルの `metadataCache.getFileCache(file)?.frontmatter` のうち `sr-due` のキーがあるものを `planSrImport` に渡す。デッキの判定は `resolveDeckForPath`（#11 の後は `resolveDeck`。タグも読む）
4. `items` が 0 件なら、`TEXT.srNothing(skipped)`（飛ばした件数があれば添える）を通知して終わる
5. `deck` が null の項目があれば、`DeckSuggestModal`（今のデッキの一覧。新しい名前なら設定に追加する、今のコマンドの登録と同じ `resolveDeck` の流れ）。タイトル（プレースホルダー）は `デッキが決まらない {n} 件の登録先` 。閉じた（選ばなかった）ら、その項目を除く
6. 確認のダイアログ（`buildSrImportConfirm`）：
   - タイトル `Spaced Repetition の予定を取り込む`
   - 本文 `{n} 件のノートを復習対象に登録し、sr-due を次の復習日、sr-interval をステージに変換します。履歴は空で始まります。` ＋ デッキごとの件数（`Deck A：12 件、Deck B：3 件`） ＋ 飛ばす件数（`登録済みの {a} 件と、sr-due を読めない {b} 件は取り込みません。`） ＋ `取り込んだ後は、Spaced Repetition プラグインのノートの復習を止めてください（両方で予定が進みます）。`
   - 一覧：先頭5件のパス（`.md` なし）、残りは「ほか N 件」
   - 確定（青）：`sr-* を残して取り込む`
   - 選択肢（赤）：`sr-* を消して取り込む`
7. `actions.importSr(items, removeSr, today)`：`beginBulk` → `runBulk`（`write` は `importSrNote(app, path, { deckName, intervals, examDate, today, removeSr }, onWritten)`、`onBusy: 'skip'`）。`today` は確認を出した時点の日付（登録と同じ考え方）
8. 結果の通知：`{n} 件を取り込みました`＋（あれば）`（そのあいだに登録されていた {k} 件はそのまま）`＋失敗の件数。失敗があれば長めに出し、開発者コンソールに全件

`applySrImport` の中身：

1. `study-deck` が空でない文字列なら false
2. `nextDate = parseSrDue(fm['sr-due'])`。null なら false
3. `stage = stageForInterval(parseSrInterval(fm['sr-interval']), intervals)`
4. 試験日の前倒し（`examDate && daysBetween(today, examDate) > 0 && nextDate > examDate` なら `examDate`）
5. `study-deck`・`study-stage`・`study-next` を書き、`study-history` がリストでなければ `[]`
6. `removeSr` なら `sr-due`・`sr-interval`・`sr-ease` を消す。ほかのキーは触らない
7. true

### 4.4 UI（文言、表示の条件、CSS、狭い幅とタッチ操作）

| キー | 文言 |
| --- | --- |
| `srCommand` | `Spaced Repetition の予定を取り込む` |
| `srNothing` | `取り込める Spaced Repetition の予定はありません` |
| `srNothingSkipped(a, b)` | `取り込める Spaced Repetition の予定はありません（登録済み {a} 件、sr-due を読めない {b} 件）` |
| `srPickDeck(n)` | `デッキが決まらない {n} 件の登録先` |
| `srTitle` | `Spaced Repetition の予定を取り込む` |
| `srMessage(n)` | §4.3 の 6 |
| `srDeckCount(deck, n)` | `{deck}：{n} 件` |
| `srSkipped(a, b)` | `登録済みの {a} 件と、sr-due を読めない {b} 件は取り込みません。` |
| `srStopNote` | `取り込んだ後は、Spaced Repetition プラグインのノートの復習を止めてください（両方で予定が進みます）。` |
| `srKeep(n)` | `sr-* を残して {n} 件を取り込む` |
| `srRemove(n)` | `sr-* を消して {n} 件を取り込む` |
| `srImporting(done, total)` | `取り込んでいます… {done}/{total}` |
| `srImported(n)` | `{n} 件を取り込みました` |
| `srEnrolledSkipped(k)` | `（そのあいだに登録されていた {k} 件はそのまま）` |
| `srFailed(count, firstPath)` | `{count} 件を取り込めませんでした（最初：{firstPath}）` |

- 「消して」は赤（`warning: true`）：SR の予定が消え、Study Curve の側からは元に戻せないため
- 「残して」は青。残した `sr-*` は SR がそのまま読むので、やめたくなったら「このノートを復習対象から外す」で元の状態に戻る
- CSS は足さない

### 4.5 設定とデータの互換性

- 設定は足さない。`data.json` は、デッキの選択で新しいデッキを足したときだけ変わる（今の登録のコマンドと同じ）
- frontmatter のキーは今の `study-*` だけを書く。`sr-*` を消すのは「消して」を選んだときだけ
- 取り込んだノートは履歴が空なので、#10 の「新規」（ステージ 0・履歴が空）の定義では、ステージ 0 で取り込んだものが新規に数えられる（§9 の 3）
- ボードの手応えの点は、履歴が空なので「初回」と出る（取り込み前の復習は数えない）

## 5. エッジケースとエラー処理

| 場面 | 扱い |
| --- | --- |
| `sr-due` が `2026-09-25`・`2026-09-25T10:00`・`25-09-2026`・`Fri Sep 25 2026` | どれも `2026-09-25` |
| `sr-due` が `2026-02-30`、`tomorrow`、数値 | 読めない（飛ばす） |
| `sr-due` が過去 | そのまま。今日の復習に遅延として出る（#10 の振り分けで均せる） |
| `sr-interval` がない・`"14"`（文字列）・`2.5` | ステージ 0・14 として読む・2 として読む（小数は切り捨て） |
| `sr-due` だけで `sr-interval` がない | ステージ 0 で取り込む |
| 既に `study-deck` がある | 取り込まない（確認に件数）。`sr-*` も消さない |
| 確認を出してから書くまでに、SR で復習されて `sr-due` が変わった | 書く時点の値で変換する |
| 確認を出してから書くまでに、ほかの端末で登録された | 書かない（通知の「そのあいだに登録されていた」に数える） |
| 書き込みの途中で失敗した | そのノートは書かれていない（`processFrontMatter` は1回の書き込み）。`sr-*` も残る |
| `sr-*` を消した後に、Study Curve をやめたい | 戻せない（確認の赤いボタンの理由）。README に書く |
| SR のフラッシュカードのあるノート（本文に `<!--SR:…-->`） | 本文は変えない。ノートの `sr-*` があれば取り込む |
| SR の復習の対象のタグ（`#review`）だけで、`sr-due` がない（一度も復習していない） | 対象外（予定がないので、引き継ぐものがない。今の登録で足りる） |
| 1000 件 | まとめての処理の進み具合の通知（今の登録と同じ） |
| デッキを選ぶダイアログで、新しい名前を入れた | 設定に足してから取り込む（今の登録のコマンドと同じ。設定に足せなければ、その項目を除く） |
| 試験日を過ぎたデッキ | 前倒ししない |
| ほかのまとめての処理の最中 | 始めない（今の文言で通知） |

## 6. テスト

### 6.1 ユニットテスト（ケースの表）

`tests/srImport.test.ts`（intervals は既定、today = `2026-09-20`）：

| # | 関数 | 入力 | 期待 |
| --- | --- | --- | --- |
| 1 | `parseSrDue` | `2026-09-25`、`2026-09-25T10:00`、`25-09-2026`、`Fri Sep 25 2026` | `2026-09-25` |
| 2 | `parseSrDue` | `2026-02-30`、`31-02-2026`、`tomorrow`、`20260925`、null | null |
| 3 | `parseSrDue` | `new Date(2026, 8, 25)` | `2026-09-25` |
| 4 | `parseSrInterval` | `14`、`"14"`、`2.5`、`0`、`-3`、`"x"` | 14、14、2、null、null、null |
| 5 | `stageForInterval` | null、1、2、3、6、7、13、14、29、30、59、60、89、90、400 | §4.3 の表のとおり |
| 6 | `stageForInterval` | 間隔 `2, 5, 10`、日数 4・5・100 | 0・1・2 |
| 7 | `planSrImport` | `sr-due` あり・`study-deck` なし | items に入る（stage・nextDate つき） |
| 8 | `planSrImport` | `study-deck` あり | skipped `enrolled` |
| 9 | `planSrImport` | `sr-due` が読めない | skipped `unreadableDue` |
| 10 | `planSrImport` | デッキが判定できない | `deck: null` |
| 11 | `planSrImport` | `sr-due` のキーがないノート | どちらにも入らない |
| 12 | `applySrImport` | 残す | `study-*` が入り、`sr-*` も残る。ほかのキー（`tags`、`title`）はそのまま |
| 13 | `applySrImport` | 消す | `sr-due`・`sr-interval`・`sr-ease` が消え、`study-*` が入る |
| 14 | `applySrImport` | `study-deck` がある | false、fm は同じ（`sr-*` も消さない） |
| 15 | `applySrImport` | `sr-due` が読めない | false、fm は同じ |
| 16 | `applySrImport` | 試験日 `09-22`、`sr-due` `09-30` | `study-next` は `09-22` |
| 17 | `applySrImport` | 試験日が過去 | 前倒ししない |
| 18 | `applySrImport` | `study-history` がもとからリスト | 残す |

`tests/srImportConfirm.test.ts`：件数・デッキごとの件数・飛ばす件数の文言、先頭5件と「ほか N 件」、2つのボタンの文言と色。`tests/actions.test.ts`：`importSr` の通知（取り込んだ件数、そのあいだに登録されていた件数、失敗）、ほかのまとめての処理の最中は null。

### 6.2 手動での確認手順

1. 確認用の Vault に SR プラグインを入れ、ノート単位の復習でノートを数件復習して `sr-*` を作る（SR がない環境では、`sr-due`・`sr-interval`・`sr-ease` を手で書いたノートで代える。どちらでしたかを PR に書く）
2. コマンド「Spaced Repetition の予定を取り込む」で、確認のダイアログの件数とデッキごとの件数が合っている
3. デッキのフォルダの外のノートがあると、確認の前にデッキを選ぶダイアログが出る。Esc で閉じると、その分が件数から減る
4. 「残して」で取り込み、各ノートの `study-next` が `sr-due` と同じ日、`study-stage` が §4.3 の表のとおり、`sr-*` が残っている
5. 別のノートで「消して」を選び、`sr-*` だけが消えて、`tags` などは残っている
6. もう一度コマンドを実行すると、「取り込める予定はありません（登録済み N 件…）」
7. ボードの今日の復習と予定のグラフに、取り込んだノートが予定日どおりに出る

## 7. 実装の手順（コミットの単位）

1. `srImport.ts`（読み方、ステージ、計画、書き込みの純粋関数）とテスト
2. `importSrNote` と `StudyActions.importSr`、テスト
3. 確認の文言（`srImportConfirm.ts`）とテスト
4. コマンド（洗い出し、デッキの選択、確認）
5. README（移行の節、コマンドの表、プライバシーの項）

## 8. やらないこと・残るリスク

- SR のフラッシュカード（本文の `<!--SR:…-->`）の取り込み
- `sr-ease` の利用
- 履歴を作ること（§3）
- 取り込んだ後に SR の設定を変えること（SR の設定は SR のもの）
- 既に `study-*` のあるノートを上書きすること
- 取り込みの取り消し（「残して」なら外すだけで戻る。「消して」は戻せないので赤）
- リスク：SR の frontmatter の形（キー名、日付の書式）は SR の版で変わることがある。実装の時点の SR の公開されているソースで、書く形と読む形を確かめ、違えば `parseSrDue` を合わせる
- リスク：SR の設定で、ノートの復習のキーの名前を変えられる版があるなら、そのキーは読まない（README に「既定のキー名だけ」と書く）

## 9. 判断してほしい点

決定（2026-12-30）：すべて A（推奨案）で進める。

1. 間隔からステージへの丸め方
   - A（推奨）：`sr-interval` 以下で最も大きい間隔のステージ（短いほうに寄せる。忘れる側に倒れない）
   - B：いちばん近い間隔のステージ（SR の間隔に近いが、長いほうに寄ると次の間隔が SR より長くなる）
2. デッキが判定できないノート
   - A（推奨）：確認の前にデッキを1つ選んでもらい、まとめてそのデッキにする（選ばなければ取り込まない）
   - B：取り込まずに件数だけ知らせる（デッキのフォルダを設定してから、もう一度実行してもらう）
3. 取り込んだノートと #10 の「新規」
   - A（推奨）：何もしない。ステージ 0 で取り込んだノートは新規として数え、新規の1日上限がかかる（取り込み前の復習の記録はないので、事実のとおり）
   - B：取り込んだ日付の履歴を1件（`YYYY-MM-DD ok` など）書き、新規に数えない。上限で止まらないが、採点していない記録が残る
