# #10 新規の1日上限と、初回日・遅延の分散：詳細設計

- Issue：#10 ／ 優先度：P4 ／ 前提：なし（#14 の取り込みと「新規」の定義が関わる。§4.5）

## 1. 目的と完了条件

まとめて登録したノートが同じ日に一度に出る問題と、復習をしばらく休んだあとの遅延の山を、件数の上限と日付の振り分けでならす。

完了条件：

1. 設定「新規の1日上限」（`newDailyLimit`、整数、0 は無制限、既定 0）がある
2. 上限が N のとき、今日の復習（ボード、`study-today`、ステータスバー、`getDueQueue`、コマンド「今日の復習を始める」）に出る新規のノートは、今日すでに始めた新規の数を引いて、残り N 件まで。新規を採点しても、次の新規が繰り上がって出てこない
3. 新規は「休止していない、ステージ 0、履歴が空」のノート。直前総ざらいの期間中のデッキのノートは、上限に数えず、すべて出す。そのデッキで今日始めたノートも「今日すでに始めた新規」に数えない（総ざらいで採点しても、ほかのデッキの残りの枠は減らない）
4. 「今日すでに始めた新規」は、今日の採点の前は新規だったと履歴とステージから分かるノート（§3）。#14 でステージ 1 以上・履歴なしで取り込んだノートを今日初めて採点しても、新規の枠を使わない
5. 「1日に出す上限」（`dailyLimit`）は今までどおり、新規の上限を当てた後の全体の件数にかかる
6. ボードのまとめての登録（デッキの「すべて登録」、フォルダの「登録」）の確認に、新規の1日上限が 1 以上で対象がそれより多いときだけ、「1日 N 件ずつ登録（9/21(月)〜9/25(金)）」の選択肢が出る。選ぶと、初回の復習日を一覧の順に N 件ずつ1日ずらして書く
7. コマンド「遅れている復習を数日に振り分ける」（ID `spread-overdue`）で、日数を入れ、確認してから、遅れているノートの `study-next` を今日からその日数に均等に振り直す。ステージと履歴は変えない
8. 振り分けの後の通知に「取り消す」のボタンがあり、振り分けの後に `study-stage`・`study-next`・`study-history` のどれも変わっていないノートだけを元の `study-next` に戻す。振り分けの後に採点したノートは、次回日が振り分けた日と同じでも戻さない
9. 変えないもの（frontmatter のキーと履歴の書式、既存のコマンドの ID、公開 API の引数）は変わらない

## 2. 現状

- 今日の復習は `src/studyCurve/reviewQueue.ts:40` の `buildQueue`。並べた後、`dailyLimit` で先頭から切る（`:78`）。新規かどうかは見ていない
- まとめての登録は、ボードの `confirmEnroll`（`src/studyCurve/StudyBoardView.ts:611`）で確認してから `StudyActions.enrollMany`（`src/studyCurve/actions.ts:538`）。初回日はすべて `initialNextDate`（今日 + ステージ 0 の間隔。試験日で前倒し）
- 確認の文言は `src/studyCurve/enrollConfirm.ts` の `buildEnrollConfirm`。`ConfirmModal` は、確定のほかに1つだけ選択肢（`alternative`）を出せる（`src/studyCurve/ConfirmModal.ts:24`）
- 予定日だけを動かす処理は「明日に送る」（`src/studyCurve/studyMutator.ts` の `postponeNote`）だけ。まとめての処理の仕組み（`runBulk`：ノートごとの排他、進み具合の通知、1件の失敗で止めない）は登録・名前の変更・解除で使っている

## 3. 方針

- 新規の上限は `buildQueue` の中で当てる。`buildQueue` は描き直しのたびに一から計算するので、出した件数を覚えておく方法では、採点した新規が新規でなくなった時点で次の新規が出てしまうため。「今日すでに始めた新規」は、ノートの今の値から数える：
  - 履歴が1件以上あり、その記録がすべて今日の日付で、ステージ 0 から履歴の手応えを順に `nextStage` で当てた結果が今のステージと同じノート（今日の採点の前はステージ 0・履歴なし、つまり新規だったと分かる）
  - 履歴の最初の日付だけで見ると、#14 でステージ 1 以上・履歴なしで取り込んだノートを今日初めて採点したときにも数えてしまう（取り込んだノートは新規ではない。#14 §9 の 3）。ステージ 3 から ◯ ならステージ 4、△・☆ なら 3 のままで、ステージ 0 から当てた 1・0 と違うので見分けられる
  - ✗ だけはどちらもステージ 0 になるので見分けられず、数える（出す新規が1件減る側に倒れる。§8）
  - 直前総ざらいの期間中のデッキのノートは数えない。そのデッキの新規は上限の外で出すので、採点して数えると、ほかのデッキの枠を減らしてしまう
- 振り分けの日付の計算は純粋関数にし、ユニットテストで固める（`src/studyCurve/spread.ts`）
- 書き込みは今のまとめての処理（`runBulk`）に乗せる。登録は `enrollNote` に初回日の指定を足し、振り直しは新しい `rescheduleNote`
- 振り直しは、計画した時点の `study-next` と書く時点の値が同じノートだけを書く（そのあいだに採点・同期で変わったノートを上書きしない）
- 取り消しは、採点の取り消しと同じ記録の仕方にする：振り直しの書き込みの中で、書く前と後の `study-stage`・`study-next`・`study-history`（`GradeUndo`）を残し、取り消す時点の3つが書いた後の値のままのノートだけを書く前の値に戻す（`undoGradeNote` をそのまま使う）。予定日だけで比べると、振り分けの後に採点して次回日がたまたま振り分けた日と同じになったノートで、採点の後の予定日を戻してしまうため
- 新規の上限の既定は 0（無制限）。更新しただけで今日の復習の件数が変わらないように

採らなかった方法：

- 出した新規の件数を data.json に日付ごとに保存する：端末をまたぐと数が合わない。同期で data.json の衝突も増える
- 新規を今日の復習の末尾に回す（Anki の既定）：並びの規則（遅延 → 今日 → 直前、同じならステージの低い順）を変えることになる。上限だけで山はならせる
- まとめての登録で、初回日を分けるかをチェックボックスで選ぶ：`ConfirmModal` に入力欄を足すことになる。選択肢のボタン（`alternative`）で足りる
- 新規を始めた日を frontmatter の新しいキーに書いて「今日始めた」を数える：✗ の場合も見分けられるが、README §4 の変えないキーが増え、採点のたびに書くキーも増える。履歴とステージで分かる範囲で足りる
- 「今日始めた」を履歴が今日の1件だけのノートに限る：同じ日に2回採点した新規（✗ の後にノートを開いて ◯ など）を数えなくなり、次の新規が繰り上がって出る

## 4. 詳細

### 4.1 変更するファイル

| ファイル | 変更 |
| --- | --- |
| `src/studyCurve/reviewQueue.ts` | `QueueOptions.newDailyLimit`、`isNewNote`、`startedToday`、`buildQueue` の上限 |
| `src/studyCurve/spread.ts` | 新規。`spreadFirstDates`、`planOverdueSpread` |
| `src/settings.ts` | 設定 `newDailyLimit`（`INTEGER_SETTINGS`、既定値、整える処理、画面）、`queueOptions` |
| `src/studyCurve/StudyTodayBlock.ts` | なし（`queueOptions` を通るので上限がかかる）。`limit:` は今までどおり `dailyLimit` だけを変える |
| `src/studyCurve/enrollConfirm.ts` | `EnrollConfirmInput.spread`、選択肢の文言 |
| `src/studyCurve/StudyBoardView.ts` | `confirmEnroll` で選択肢を出し、`enrollMany` に初回日を渡す |
| `src/studyCurve/studyMutator.ts` | `EnrollOptions.nextDate`、`applyReschedule`、`rescheduleNote` |
| `src/studyCurve/actions.ts` | `enrollMany` の初回日、`spreadOverdue`、`undoSpread` |
| `src/main.ts` | コマンド `spread-overdue` |
| `tests/reviewQueue.test.ts`・`tests/spread.test.ts`（新規）・`tests/enrollConfirm.test.ts`・`tests/studyMutator.test.ts`・`tests/actions.test.ts`・`tests/settings.test.ts`・`tests/settingDefinitions.test.ts` | §6.1 |
| `README.md`・`README.ja.md` | 設定、コマンド、まとめての登録の説明 |

### 4.2 型と関数（TypeScript のシグネチャ）

```ts
// src/studyCurve/reviewQueue.ts
export interface QueueOptions {
	// …今の項目
	/** 1日に出す新規の上限。0 で無制限（#10） */
	newDailyLimit: number;
}

/** 新規：休止していない、ステージ 0、履歴が空 */
export function isNewNote(note: StudyNote): boolean;

/**
 * 今日始めた新規：今日の採点の前は新規だった（ステージ 0・履歴なし）と分かるノート。
 * 履歴が1件以上あり、記録がすべて today の日付で、ステージ 0 から記録の手応えを順に
 * nextStage(stage, grade, maxStage) で当てた結果が note.stage と同じなら true。
 * 休止と直前総ざらいはここでは見ない（buildQueue で除く）
 */
export function startedToday(note: StudyNote, today: string, maxStage: number): boolean;
```

`buildQueue` の手順（今の並べ替えの後、`dailyLimit` の前に足す）：

1. `started = notes.filter((n) => !n.suspended && !isSprintDeck(findDeck(n.deck, decks), today, finalSprintDays) && startedToday(n, today, maxStage)).length`（`maxStage` は `intervals` の数 − 1。間隔が空なら `DEFAULT_INTERVALS` で。採点の `scheduleReview` と同じ）、`remaining = newDailyLimit > 0 ? max(newDailyLimit - started, 0) : Infinity`
2. 並べた順に見て、`isNewNote(item.note) && !item.inSprint` のものは、`remaining` が 0 なら除き、そうでなければ `remaining--`
3. 残りを `dailyLimit` で切る（今のまま）

```ts
// src/studyCurve/spread.ts

/**
 * まとめての登録の初回日。count 件を perDay 件ずつ、firstDate から1日ずつずらす。
 * 試験日（今日より後）を越える日は試験日にする。戻り値の i 番目が i 件目の日付
 */
export function spreadFirstDates(
	count: number,
	perDay: number,
	firstDate: string,
	examDate: string | null,
	today: string,
): string[];

export interface OverdueSpreadItem {
	filePath: string;
	/** 計画した時点の study-next（書く時点にこの値でなければ書かない） */
	from: string;
	to: string;
}

export interface OverdueSpreadPlan {
	items: OverdueSpreadItem[];
	/** 日付ごとの件数（今日から days 日分。0 件の日も含む） */
	perDay: { date: string; count: number }[];
	/** 直前総ざらいの期間中で対象外にした件数 */
	sprintSkipped: number;
}

/**
 * 遅れている（休止していない、予定日が今日より前）ノートを、今日から days 日に均等に振り分ける。
 * 順は今日の復習と同じ（遅れの大きい順、同じならステージの低い順、名前の順）で、前から今日・明日…に入れる。
 * 1日の件数は ceil(件数 / days)。直前総ざらいの期間中のデッキは対象外（明日に送るのと同じ）。
 * 試験日（今日より後）を越える日は試験日にする
 */
export function planOverdueSpread(
	notes: readonly StudyNote[],
	options: Pick<QueueOptions, 'decks' | 'finalSprintDays'>,
	today: string,
	days: number,
): OverdueSpreadPlan;

/** 振り分けの日数の入力の検証（1〜60 の整数。全角の数字も読む） */
export function parseSpreadDays(raw: string): ParseResult<number>;
export const SPREAD_DAYS_DEFAULT = 7;
export const SPREAD_DAYS_MAX = 60;
```

```ts
// src/studyCurve/studyMutator.ts
export interface EnrollOptions {
	// …今の項目
	/** 初回の復習日を、計算せずにこの日にする（#10 の分けての登録） */
	nextDate?: string;
}

/** 振り直しの前の値が from のままでなかった（そのあいだに採点・同期で変わった） */
export class RescheduleConflictError extends Error {}

/**
 * study-next が from（parseNextDate で読んだ値。null は未設定）なら to にする。ステージと履歴は変えない。
 * 復習対象でない、または from でなければ RescheduleConflictError で fm を変えない
 */
export function applyReschedule(fm: Record<string, unknown>, from: string | null, to: string): void;

/**
 * applyReschedule をファイルに。書いたら、同じ書き込みの中で読んだ書く前と後の
 * study-stage・study-next・study-history（採点の取り消しと同じ GradeUndo）を返す。
 * from でなければ null（書き戻さない）
 */
export async function rescheduleNote(
	app: App, filePath: string, from: string | null, to: string, onWritten?: OnWritten,
): Promise<GradeUndo | null>;
```

```ts
// src/studyCurve/actions.ts
async enrollMany(
	files: TFile[],
	deck: DeckConfig,
	today?: string,
	/** ファイルごとの初回日。指定のないファイルは今までどおり計算する */
	firstDates?: ReadonlyMap<TFile, string>,
): Promise<EnrollManyResult | null>;

/** 振り分けを書き、通知に「取り消す」を付ける。ほかのまとめての処理の最中なら null */
async spreadOverdue(plan: OverdueSpreadPlan): Promise<BulkResult | null>;

/** 振り分けの取り消しの記録。書けたノートごとに、rescheduleNote が返した書く前と後の値 */
interface SpreadRecord {
	items: { filePath: string; undo: GradeUndo }[];
}

/**
 * 直前の振り分けを取り消す。undoGradeNote（applyUndoGrade）で、3つのキーが振り分けで書いた値のままの
 * ノートだけを書く前に戻す。UndoConflictError のノート（そのあいだに採点・明日に送る・同期で変わった）は戻さずに数える
 */
private undoSpread(record: SpreadRecord): Promise<void>;
```

### 4.3 処理の流れ

新規の上限：§4.2 の `buildQueue` の手順。`getDueQueue` も `buildQueue` を通るので、ステータスバーと Templater の結果にもかかる（引数は変えない）。

分けての登録：

1. `confirmEnroll`：`perDay = settings.newDailyLimit`。`perDay > 0 && files.length > perDay` なら、`spreadFirstDates(files.length, perDay, firstReview, deck.examDate, today)` を作る
2. `buildEnrollConfirm` に `spread: { perDay, firstLabel, lastLabel, days }` を渡す。確認の選択肢（`alternative`、色なし）は `1日 {perDay} 件ずつ登録（{first}〜{last}）`
3. 選択肢を押したら、`files[i]` に `dates[i]` を対応させた `Map<TFile, string>` を作って `enrollMany(files, deck, today, map)`。確定のボタンは今までどおり（すべて同じ初回日）
4. `enrollMany` は書くときに `firstDates.get(file)` を `EnrollOptions.nextDate` に渡す。`TFile` を鍵にするので、処理の途中で名前が変わっても対応はずれない
5. 結果の通知に、日付の範囲を添える：`{n} 件を「{deck}」に登録しました（初回 9/21(月)〜9/25(金)）`

遅延の振り分け：

1. コマンド `spread-overdue` の `checkCallback`：常に true（遅れが0件のときも出し、実行して知らせる。コマンドが出たり消えたりして探せなくならないように）
2. 実行：`planOverdueSpread(index.notes, …, today, 1)` で件数だけを先に数え、0 件なら `TEXT.noOverdue` を通知して終わる
3. `TextInputModal`：タイトル `遅れている復習を振り分ける`、`initialValue` は `7`、`describe` は `遅れている {n} 件を、今日から何日に分けるか（1〜60）`、`validate` は `parseSpreadDays` のエラーの文言（正しければ null）
4. 確定したら `plan = planOverdueSpread(…, days)`。`ConfirmModal`：
   - タイトル `遅れている復習を振り分ける`
   - 本文 `遅れている {n} 件の次回の復習日を、今日から {days} 日に振り分けます。1日およそ {perDay} 件です。ステージと履歴は変わりません。`＋直前総ざらいで外したものがあれば `直前総ざらいの期間中のデッキの {k} 件はそのままです。`
   - 一覧（`details`）は日付ごとの件数の先頭5日（`9/20(日)：12 件`）、残りは「ほか N 件」の欄に日数
   - 確定 `{n} 件を振り分ける`、`warning: true`（多くのノートの予定日を書き換え、取り消せるのはこの起動のあいだの1回だけのため）
5. `actions.spreadOverdue(plan)`：`beginBulk` → `runBulk`（`write` は `rescheduleNote(app, path, item.from, item.to, onWritten)`、`onBusy: 'skip'`）。ファイルは `vault.getFileByPath`、見つからないものは失敗に数える。`rescheduleNote` が返した `GradeUndo` を、ファイルのパスと組にして `SpreadRecord` に溜める（null は飛ばした件数に数え、記録しない）
6. 終わったら通知 `{n} 件を今日から {days} 日に振り分けました`（変わっていて飛ばした件数があれば `（そのあいだに変わった {k} 件はそのまま）`）＋「取り消す」のボタン（`messageWithAction`、表示は長め）
7. 「取り消す」：`SpreadRecord` を持ち、`runBulk` で `undoGradeNote(app, path, undo, onWritten)`（採点の取り消しと同じ関数。`study-stage`・`study-next`・`study-history` が振り分けの後の値のままなら書く前に戻す。振り直しで変わるのは `study-next` だけなので、戻るのも `study-next` だけ）。`UndoConflictError` は失敗ではなく「変わっていた」に数える。通知は `TEXT.spreadUndone(n)`、変わっていたものがあれば `TEXT.spreadChangedSkipped(k)` を添える。新しい振り分けをしたら、古い記録は捨てる（古い通知のボタンは `TEXT.spreadUndoStale` で断る）

### 4.4 UI（文言、表示の条件、CSS、狭い幅とタッチ操作）

| キー | 文言 |
| --- | --- |
| `newDailyLimitName`（設定） | `新規の1日上限` |
| `newDailyLimitDesc` | `まだ一度も採点していないノート（ステージ0で履歴が空）を、今日の復習に1日に出す最大件数。今日すでに始めた分も数える。0で無制限。直前総ざらいの期間中のデッキには効かない。まとめて登録するときに、この件数ずつ初回日を分けられる。` |
| `spreadOption(perDay, first, last)`（確認の選択肢） | `1日 {perDay} 件ずつ登録（{first}〜{last}）` |
| `enrolledSpread(n, deck, first, last)` | `{n} 件を「{deck}」に登録しました（初回 {first}〜{last}）` |
| `spreadCommand`（コマンド名） | `遅れている復習を数日に振り分ける` |
| `noOverdue` | `遅れている復習はありません` |
| `spreadDaysTitle` | `遅れている復習を振り分ける` |
| `spreadDaysDesc(n)` | `遅れている {n} 件を、今日から何日に分けるか（1〜60）` |
| `spreadDaysInvalid` | `1 から 60 までの整数を入れてください` |
| `spreadMessage(n, days, perDay)` | §4.3 の 4 |
| `spreadSprintSkipped(k)` | `直前総ざらいの期間中のデッキの {k} 件はそのままです。` |
| `spreadDay(date, count)` | `{date}：{count} 件` |
| `spreadConfirm(n)` | `{n} 件を振り分ける` |
| `spreading(done, total)` | `振り分けています… {done}/{total}` |
| `spreadDone(n, days)` | `{n} 件を今日から {days} 日に振り分けました` |
| `spreadChangedSkipped(k)` | `（そのあいだに変わった {k} 件はそのまま）` |
| `spreadUndone(n)` | `振り分けを取り消しました（{n} 件）` |
| `spreadUndoStale` | `この振り分けは、あとの振り分けがあるため取り消せません` |
| `spreadFailed(count, firstPath)` | `{count} 件を振り分けられませんでした（最初：{firstPath}）` |

- 設定の欄は「復習間隔」の見出しの「1日に出す上限」の下。整数の欄（`integerRow`）
- CSS は足さない（今のダイアログと通知を使う）

### 4.5 設定とデータの互換性

- `newDailyLimit` を足すだけなので移行は要らない。`INTEGER_SETTINGS` に `newDailyLimit: { min: 0 }` を足せば、整える処理と画面の検証に同じ下限が使われる
- `QueueOptions` に項目が増えるので、`queueOptions` と、`QueueOptions` を組み立てているテストを直す
- frontmatter に新しいキーは書かない。振り直しは `study-next` だけ、分けての登録は今の登録と同じキー
- 「新規」の定義は #14 の取り込みにかかわる：取り込んだノートは履歴が空なので、ステージ 0 で取り込んだものは新規に数える（#14 の §9 の 3）。ステージ 1 以上で取り込んだものは新規ではなく、今日初めて採点しても「今日始めた」に数えない（✗ を除く。§3）
- 「今日始めた」を履歴とステージで決めるので、手で `study-history` を今日の日付だけにし、ステージをそれに合う値にしたノートは「今日始めた」に数える

## 5. エッジケースとエラー処理

| 場面 | 扱い |
| --- | --- |
| 上限 10、今日すでに新規を 10 件採点した | 新規は出ない（採点しても繰り上がらない） |
| 新規を ☆（初見）で採点した | 履歴に `new` が入るので新規でなくなり、「今日始めた」に数える（ステージ 0 から ☆ で 0。今のステージ 0 と同じ） |
| 新規を同じ日に2回採点した（✗ の後に、ノートを開いて ◯） | 記録がすべて今日で、0 → 0 → 1 が今のステージ 1 と同じなので、1件として数える |
| #14 でステージ 3・履歴なしで取り込んだノートを、今日初めて ◯・△・☆ で採点した | 新規ではなく、「今日始めた」にも数えない（ステージ 0 から当てると 1・0・0 で、今のステージ 4・3・3 と違う）。新規の枠は減らない |
| 同じノートを今日初めて ✗ で採点した | ステージ 0 になり、新規だったノートの ✗ と見分けられないので「今日始めた」に数える（新規の枠が1件減る。§8） |
| 直前総ざらいの期間中のデッキで、新規を採点した | そのデッキの新規は上限の外で出し、採点しても「今日始めた」に数えない。ほかのデッキの残りの枠は変わらない |
| 今日の途中で試験日を変え、デッキが直前総ざらいの期間に入った | そのデッキで今日始めたノートは数えなくなり、ほかのデッキの残りの枠が増える（描き直しのたびに一から数えるため） |
| 新規を採点した後に取り消した | 履歴が空に戻るので新規に戻り、「今日始めた」から外れる（もう一度出る） |
| 日付が変わった | 「今日始めた」が 0 になり、新しい日の上限で出る |
| 予定日が未設定の新規（手で `study-deck` だけ書いた） | 新規。上限の中で出る |
| 遅れている新規（まとめて登録して放っておいた） | 新規。遅れの大きい順に上限まで出る |
| 上限と `dailyLimit` の両方 | 新規を上限まで残した後、全体を `dailyLimit` で切る。新規が後ろのほうなら、`dailyLimit` で切られて新規が0件の日もある |
| `study-today` の `limit:` | `dailyLimit` だけを変える。新規の上限は設定の値 |
| 分けての登録で、試験日が近い | 試験日を越える日は試験日にする。選択肢の範囲の表示も試験日まで |
| 分けての登録の途中で、ほかの端末で登録された | 今と同じく `skipIfEnrolled` で飛ばす。飛ばしたノートの日付は詰めない（ほかのノートの日付は変えない） |
| 振り分けの計画の後、書くまでに採点された | `from` と違うので書かない（飛ばした件数に数える） |
| 振り分けた後、取り消すまでに一部を採点した | 採点で `study-stage`・`study-history` が変わるので戻さない（採点の後の次回日が、たまたま振り分けた日と同じでも）。戻した件数と、変わっていてそのままにした件数を通知で出す |
| 振り分けた後、採点して、その採点を取り消した | 3つのキーが振り分けの後の値に戻るので、振り分けの取り消しで元の予定日に戻す |
| 振り分けた後、明日に送った・手で `study-next` を書き換えた | `study-next` が違うので戻さない |
| 遅れが 1000 件 | まとめての処理の進み具合の通知が出る（今の登録と同じ。10 件より多いとき） |
| 振り分けの日数が遅れの件数より多い | 1日 1 件で前から入れ、後ろの日は 0 件 |
| 休止中の遅れ | 対象外（今日の復習に出ないので） |
| ほかのまとめての処理の最中 | 今と同じく `ほかのまとめての処理が終わるまでお待ちください` |
| 振り分けた日付がちょうど今日 | 今日の分として今日の復習に出る（予定日は今日になり、遅れの表示は消える） |

## 6. テスト

### 6.1 ユニットテスト（ケースの表）

`tests/reviewQueue.test.ts`（today = `2026-09-20`）：

| # | 入力 | 期待 |
| --- | --- | --- |
| 1 | `isNewNote`：ステージ 0・履歴なし／ステージ 1・履歴なし／ステージ 0・履歴 `new`／休止中 | true／false／false／false |
| 2 | `startedToday`（maxStage 6）：ステージ 1・履歴 `[09-20 ok]`／ステージ 1・`[09-19 new, 09-20 ok]`／ステージ 0・`[]`／ステージ 0・`[09-20 new]` | true／false／false／true |
| 3 | `startedToday`：#14 でステージ 3 から取り込んで今日採点した、ステージ 4・`[09-20 ok]`／ステージ 3・`[09-20 hard]`／ステージ 3・`[09-20 new]` | false／false／false |
| 4 | `startedToday`：ステージ 1・`[09-20 ng, 09-20 ok]`／ステージ 0・`[09-20 ng]` | true／true（取り込んだノートの ✗ とも見分けない。§8） |
| 5 | `startedToday`：maxStage 0（間隔が1つ）、ステージ 0・`[09-20 ok]` | true |
| 6 | 上限 0、新規 30 件 | 30 件（今までどおり） |
| 7 | 上限 10、新規 30 件、遅れ 5 件 | 遅れ 5 件＋新規 10 件 |
| 8 | 上限 10、今日始めたノート 4 件、新規 30 件 | 新規 6 件 |
| 9 | 上限 10、今日始めたノート 12 件 | 新規 0 件 |
| 10 | 上限 5、直前総ざらいの期間中のデッキの新規 20 件 | 20 件（上限に数えない） |
| 11 | 上限 10、直前総ざらいの期間中のデッキで今日始めたノート 6 件、通常のデッキの新規 30 件 | 通常のデッキの新規 10 件（総ざらいの採点で枠が減らない） |
| 12 | 上限 10、#14 でステージ 3 から取り込み、今日 ◯ で採点したノート 5 件、新規 30 件 | 新規 10 件（取り込んだノートの採点で枠が減らない） |
| 13 | 上限 10、`dailyLimit` 8、遅れ 5 件・新規 30 件 | 8 件（遅れ 5＋新規 3） |
| 14 | 上限 10、新規の順 | 今の並び（遅れの大きい順 → 名前）の先頭 10 件 |

`tests/spread.test.ts`：

| # | 入力 | 期待 |
| --- | --- | --- |
| 15 | `spreadFirstDates(25, 10, '09-21', null, '09-20')` | 10 件 `09-21`、10 件 `09-22`、5 件 `09-23` |
| 16 | 試験日 `09-22` | `09-23` の分も `09-22` |
| 17 | 試験日が過去 | 前倒ししない |
| 18 | `count` 0 | `[]` |
| 19 | `planOverdueSpread`：遅れ 10 件、3 日 | 4・4・2（今日・明日・明後日）。`from` は元の予定日 |
| 20 | 順 | 遅れの大きい順に今日から |
| 21 | 直前総ざらいのデッキの遅れ 3 件 | 対象外、`sprintSkipped` 3 |
| 22 | 休止中・予定日が今日・未設定 | 対象外 |
| 23 | 試験日（明日）のデッキ、3 日 | 明後日の分は明日 |
| 24 | 日数 > 件数 | 前から1件ずつ、後ろの日は 0 件（`perDay` に 0 の日も出る） |
| 25 | `parseSpreadDays`：`7`、`７`、`0`、`61`、`1.5`、`''` | 7、7、エラー、エラー、エラー、エラー |

`tests/studyMutator.test.ts`：

| # | 入力 | 期待 |
| --- | --- | --- |
| 26 | `applyReschedule`：`study-next: 2026-09-01`、from `09-01`、to `09-22` | `09-22`。ステージと履歴は同じ |
| 27 | from が違う | `RescheduleConflictError`、fm は同じ |
| 28 | `study-deck` がない | `RescheduleConflictError` |
| 29 | `study-next` が時刻付き（`2026-09-01T10:00`）、from `09-01` | 書く（`parseNextDate` で比べる） |
| 30 | `rescheduleNote`：書けた／from が違う | `before` の `next` が元の値（時刻付きならそのまま）、`after` の `next` が to、`stage`・`history` は前後で同じ／null |
| 31 | 30 の `GradeUndo` で `applyUndoGrade`：振り分けの後のまま | `study-next` が元の値に戻る。ステージと履歴は同じ |
| 32 | 30 の `GradeUndo` で `applyUndoGrade`：振り分けの後に ◯ で採点し、次回日が振り分けた日と同じになった | `UndoConflictError`、fm は採点の後のまま（履歴とステージが違う） |
| 33 | `enrollNote` の `nextDate` | 計算せずにその日付 |

`tests/enrollConfirm.test.ts`：`spread` があるとき・ないときの文言。`tests/actions.test.ts`：`enrollMany` の `firstDates`、`spreadOverdue` の通知と飛ばした件数、取り消し（3件を振り分け、1件を採点してから取り消す → 2件だけ戻り、採点した1件はステージ・予定日・履歴が採点の後のまま、通知に `（そのあいだに変わった 1 件はそのまま）`。古い記録は断る）。`tests/settings.test.ts`：`newDailyLimit` の整える処理（`-1`・`'5'`・`2.5` は既定値）。

### 6.2 手動での確認手順

1. 新規の1日上限を 3 にして、未登録のノート 10 件をまとめて登録する。確認に「1日 3 件ずつ登録（…〜…）」が出る。確定のボタンで登録し、翌日にした端末の日付で今日の復習に新規が 3 件だけ出る
2. その 3 件を採点しても、次の新規が出ない。1件を取り消すと1件出る
3. 「1日 3 件ずつ登録」で登録し、各ノートの `study-next` が 3 件ずつずれている。結果の通知に日付の範囲がある
4. 遅れているノートを作り（`study-next` を過去に）、コマンド「遅れている復習を数日に振り分ける」で 3 日を入れる。確認の日ごとの件数のとおりに `study-next` が変わる
5. 振り分けの後、1件を採点してから通知の「取り消す」を押す。採点したもの以外が元の日付に戻り、採点したノートのステージ・次回日・履歴は採点のまま
6. 直前総ざらいの期間中のデッキの遅れは、確認の本文で「そのまま」と出て、書き換わらない
7. ステータスバーの件数、`study-today`、`getDueQueue()`（開発者コンソール）が上限を反映している
8. 上限 3 で、試験日を近くにして直前総ざらいの期間に入れたデッキのノートを数件採点しても、ほかのデッキの新規が 3 件のまま出る
9. ステージ 3・履歴なし（`study-history: []`）のノートを手で作り（#14 の取り込みの形）、今日 ◯ で採点しても、出る新規の件数が減らない

## 7. 実装の手順（コミットの単位）

1. 新規の1日上限：`reviewQueue.ts`、設定、テスト
2. `spread.ts`（`spreadFirstDates`・`planOverdueSpread`・`parseSpreadDays`）とテスト
3. 分けての登録：`EnrollOptions.nextDate`、`enrollMany` の `firstDates`、`enrollConfirm`、ボード
4. 振り直し：`applyReschedule`・`rescheduleNote`、`spreadOverdue`・取り消し、コマンド
5. README

## 8. やらないこと・残るリスク

- 1日に出す新規の数を data.json に記録すること（§3）
- 新規を今日の復習の末尾に回すこと
- 振り分けで、各日のもともとの予定の件数を見て空いている日に多く入れること（均等に入れるだけ。確認に日ごとの件数を出す）
- 振り分けの取り消しのコマンド（通知のボタンだけ。§9 の 3）
- 「復習ノートを作成」とコマンドの1件の登録を分けること（1件なので不要）
- リスク：「今日始めた」を履歴とステージで数えるので、別の端末で同じ日に始めた新規も数える（同期されていれば）。同期が遅れていると、端末ごとに出る件数がずれる
- リスク：#14 でステージ 1 以上・履歴なしで取り込んだノートを、今日初めて ✗ で採点すると、新規だったノートと見分けられず「今日始めた」に数える。その日に出る新規が1件減るだけで、翌日には戻る（§3）
- リスク：デッキのカードの「今日 N」（`summarizeDecks`）は上限をかけない今日の件数のまま。今日の復習の件数と違って見える。カードの数字は「予定日が今日までの件数」として残す

## 9. 判断してほしい点

決定（2026-12-30）：すべて A（推奨案）で進める。

1. 新規の1日上限の既定値
   - A（推奨）：0（無制限）。更新しただけで今日の復習が変わらない
   - B：10 など。まとめて登録する人には効くが、今すでに大量の新規がある人の今日の件数が急に減る
2. 振り分けの確認のボタンの色
   - A（推奨）：赤（`warning: true`）。多くのノートの予定日を書き換え、取り消しはこの起動のあいだの1回だけ
   - B：青。ステージと履歴は変わらず、遅れの日数の情報が失われるだけ
3. 振り分けの取り消し
   - A（推奨）：通知の「取り消す」のボタンだけ
   - B：コマンド「直前の振り分けを取り消す」も足す（通知を閉じた後でも取り消せる。コマンドが1つ増える）
4. 分けての登録の1日の件数
   - A（推奨）：「新規の1日上限」の値。0 なら選択肢を出さない
   - B：確認のダイアログで件数を入れる（`ConfirmModal` に入力欄を足すことになる）
