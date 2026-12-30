# #15 復習の統計を見られるようにする：詳細設計

- Issue：#15 ／ 優先度：P5 ／ 前提：なし

## 1. 目的と完了条件

日ごとの復習数、◯ の割合、続けている日数を、ボードで見られるようにする。統計の元データをどこに持つかを決める。

完了条件（推奨案 A：§3）：

1. ボードの「これからの復習量」の下に「復習の記録（直近 30 日）」の欄がある。ヘッダーのデッキの絞り込みに従う
2. 欄に、直近 30 日の日ごとの復習数の棒グラフ（今日が右端）と、次の数字がある
   - 復習数（30 日の合計）
   - ◯ の割合：◯ ÷（◯＋△＋✗）。☆ は分母に入れない。0 件なら `—`
   - 続けている日数：今日（今日まだなら昨日）からさかのぼって、1件以上採点した日が続いている日数
   - 30 日のうち採点した日数
3. 数字は、登録済みのノートの `study-history`（1ノートあたり直近 20 件）から数える。新しいファイルや data.json の項目は作らない
4. 記録が 20 件に達していて、30 日の範囲より前の記録が切られている可能性のあるノートがあれば、欄に `直近 20 件より前の記録は数えていません（N 件のノート）` と出る
5. 採点・取り消しの後、欄の数字が描き直しで変わる
6. 登録済みのノートが 5000 件でも、ボードの描き直しが目に見えて遅くならない（数えるのは各ノートの履歴の 20 件まで）

## 2. 現状

- 採点の記録は、各ノートの `study-history` に `YYYY-MM-DD ok|hard|ng|new` で、直近 20 件（`HISTORY_LIMIT`、`src/studyCurve/studyMutator.ts`）だけ残す
- 外したノートは `study-history` ごと消える（`applyUnenroll`）。消したノートの記録も残らない
- プラグイン専用のデータベースは作っていない（README の「frontmatter の仕様」：復習の状態はノートの frontmatter だけに持つ）
- 設定は data.json。同期で書き換わると読み直す（`onExternalSettingsChange`、`src/main.ts`）。新しい版の設定を読んだときは保存を止める（#27 の仕組み）
- ボードのグラフは `renderForecastChart`（`src/studyCurve/studyCardUI.ts`）。棒の高さは CSS 変数で渡す（`chartVars.ts`）

## 3. 方針

統計の元データの置き場所の比較：

| 案 | 置き場所 | 長所 | 短所 |
| --- | --- | --- | --- |
| A | 置かない。登録済みのノートの `study-history`（直近 20 件）から数える | 新しいデータも移行も要らない。同期の衝突が増えない（ノートの同期のまま）。消すべきデータがない。README の「ノートの frontmatter だけに持つ」を守れる | 長い期間は数えられない（1ノート 20 件まで）。外した・消したノートの記録は消える |
| B | data.json に日ごとの件数を足す | 長い期間を数えられる。ファイルが増えない | 採点のたびに設定ファイルを書く。2台で同じ日に採点すると data.json が同期で衝突し、どちらかの記録（と、そのとき変えた設定）が消える。新しい版の設定を読んで保存を止めているあいだは記録できない |
| C | プラグインのフォルダに専用のファイル（端末ごとに `stats/<端末の ID>.json`、追記だけ） | 端末ごとのファイルなので衝突しない。長い期間を数えられる | プラグインのフォルダが同期されるかは同期の方法と設定による（Obsidian Sync のコミュニティプラグインの同期、obsidian-git の `.obsidian` の扱い）。端末の ID を持つ必要がある（1.7.2 には公開の API がないので、ブラウザの localStorage に作る）。ファイルの読み書きの経路（`vault.adapter`）が増える |
| D | Vault の中のファイル（`<Vault>/Study Curve/log.json` など） | どの同期の方法でも同期される | Vault に利用者が作っていないファイルが増える（検索やファイルの一覧に出る）。1ファイルなら衝突、端末ごとなら C と同じく ID が要る |

推奨：**A**。Issue の「日ごとの復習数、◯ の割合、続けている日数」は、直近 30 日なら履歴の 20 件でほぼ数えられる（30 日に 20 回を超えて採点するノートは、毎日 ✗ を付け続けたものくらい）。新しいデータを持たないので、同期の衝突も移行も、消し方の説明も要らない。長い期間の統計が要ると分かったら、C を別の Issue で足す（そのときは A の数え方を初期値にできる。§4.5）。

- 数えるのは純粋関数（`src/studyCurve/stats.ts`）にし、ユニットテストで固める
- 期間は 30 日に固定する（設定を増やさない）。グラフの幅は今の予定のグラフと同じ作り
- 欄は、案内B（デッキもノートもない）のときは出さない（今の予定の欄と同じ）

採らなかった方法：B・C・D（上の表）。frontmatter の履歴を伸ばす（20 件より多く残す）は Issue で避けたいとされている（ノートの frontmatter が長くなる）。

## 4. 詳細

### 4.1 変更するファイル

| ファイル | 変更 |
| --- | --- |
| `src/studyCurve/stats.ts` | 新規。`dailyActivity`、`summarizeActivity`、`truncatedNotes` |
| `src/studyCurve/StudyBoardView.ts` | 欄 `renderStats` |
| `src/studyCurve/studyCardUI.ts` | 棒グラフ `renderActivityChart`（予定のグラフの描き方を共用） |
| `src/studyCurve/chartVars.ts` | 必要なら棒の高さの変数（今の `forecastBarVars` を使えればそれ） |
| `styles.css` | 欄の数字の並び、棒の色 |
| `tests/stats.test.ts` | 新規 |
| `README.md`・`README.ja.md` | ボードの説明（数え方と 20 件の限り） |

### 4.2 型と関数（TypeScript のシグネチャ）

```ts
// src/studyCurve/stats.ts
export const STATS_DAYS = 30;

export interface DailyActivity {
	date: string;
	total: number;
	good: number;
	hard: number;
	again: number;
	fresh: number;
}

/**
 * 今日を含む直近 days 日の、日ごとの採点の件数。古い日から順。0 件の日も含む。
 * 休止中のノートの記録も数える（採点した事実なので）。範囲の外と未来の日付の記録は数えない
 */
export function dailyActivity(notes: readonly StudyNote[], today: string, days: number): DailyActivity[];

export interface ActivitySummary {
	total: number;
	/** ◯ ÷（◯＋△＋✗）。分母が 0 なら null */
	goodRate: number | null;
	/** 今日（今日の記録がなければ昨日）から続いている、1件以上採点した日の数 */
	currentStreak: number;
	/** 範囲の中で1件以上採点した日の数 */
	activeDays: number;
}

/** dailyActivity の結果をまとめる。activity は古い日から順で、最後が今日 */
export function summarizeActivity(activity: readonly DailyActivity[]): ActivitySummary;

/**
 * 範囲の中の記録が切られているかもしれないノートの数。
 * 履歴が HISTORY_LIMIT 件あり、いちばん古い記録の日付が範囲の初日より後のノート
 * （その前にも範囲の中の記録があって、20 件を超えた分が消えた可能性がある）
 */
export function truncatedNotes(notes: readonly StudyNote[], since: string): number;
```

続けている日数は範囲（30 日）の中だけで数える。30 日続いていれば `30 日以上` と出す（範囲の外は数えないため）。

### 4.3 処理の流れ

1. `render` の中、`renderForecast` の後に `renderStats(container, scoped, today)`（`scoped` はヘッダーのデッキで絞ったノート）
2. `activity = dailyActivity(scoped, today, STATS_DAYS)`、`summary = summarizeActivity(activity)`、`cut = truncatedNotes(scoped, activity[0].date)`
3. 数字の行（4つ）を描き、`summary.total === 0` なら `この 30 日の採点の記録はありません。` だけを出してグラフを描かない
4. グラフは `renderActivityChart(section, activity, today)`：予定のグラフ（`renderForecastChart`）と同じ列の作りで、棒の高さを `total` から決める。棒の中を ◯ とそれ以外で色を分ける（予定のグラフの遅れの分の色分けと同じ CSS 変数の渡し方）。日付のラベルは 5 日おき（30 本並ぶため。狭い幅ではさらに間引く）
5. `cut > 0` なら注記を出す
6. 描き直しは今のボードと同じ（インデックスが変わったとき、日付が変わったとき）。欄だけの描き直しは作らない

### 4.4 UI（文言、表示の条件、CSS、狭い幅とタッチ操作）

| キー | 文言 |
| --- | --- |
| `statsHeading` | `復習の記録（直近 30 日）` |
| `statsTotal(n)` | `復習 {n} 件` |
| `statsGoodRate(rate)` | `◯ の割合 {rate}%`（null なら `◯ の割合 —`） |
| `statsStreak(n)` | `続けて {n} 日`（30 なら `続けて 30 日以上`。0 なら `続けて 0 日`） |
| `statsActiveDays(n)` | `採点した日 {n} 日` |
| `statsEmpty` | `この 30 日の採点の記録はありません。` |
| `statsTruncated(n)` | `直近 20 件より前の記録は数えていません（{n} 件のノート）。` |
| `statsBarLabel(date, total, good)`（棒の aria-label） | `{date}：{total} 件（◯ {good} 件）` |
| `statsRateHint`（◯ の割合の aria-label） | `◯ ÷（◯＋△＋✗）。☆ は数えない` |

- 数字は `study-curve-stats-summary` の中に横に並べ、520px 未満では 2 列に折り返す（`display: grid; grid-template-columns: repeat(auto-fit, minmax(8em, 1fr))`）
- 棒の色：◯ の分は `--color-green`、それ以外は今の予定のグラフの棒の色。テーマから上書きできるように CSS 変数で渡す（`el.style` に直接入れない）
- 予定のグラフと同じく、棒は押しても何もしない（タッチ操作の端末でもツールチップは出ない。数字は aria-label で読める）

### 4.5 設定とデータの互換性

- 設定は足さない。`data.json`・frontmatter・ファイルは何も増えない
- 既存の履歴からの移行：要らない（履歴そのものを数えるため）。今日までに採点した記録が、更新した直後から欄に出る
- 将来 C（端末ごとのファイル）を足すときは、最初に A と同じ数え方で履歴から初期値を作り、その後の採点を追記する。重複は「ノートのパス・日付・採点」で除く。その設計は別の Issue で行う
- 同期の衝突：A は新しいデータを書かないので、増えない。ノートの同期で履歴が届けば、ほかの端末の採点も数えられる

## 5. エッジケースとエラー処理

| 場面 | 扱い |
| --- | --- |
| 同じノートを同じ日に2回採点した（✗ の後に ◯） | 2 件として数える |
| 採点を取り消した | 履歴から消えるので、数からも消える |
| 外したノート、消したノート | 数えない（履歴がない）。注記はしない（README に書く） |
| 履歴に未来の日付（手で書いた、端末の日付がずれていた） | 数えない |
| 履歴の書式が崩れている | 読めない行は今の `parseHistoryEntry` で除かれている |
| トークンのない記録（`2026-09-20` だけ） | 今の読み方どおり ◯ として数える |
| 今日まだ採点していない | 続けている日数は昨日から数える（朝に 0 日と出さない） |
| 昨日も今日も採点していない | 0 日 |
| 5000 件のノート | 各ノートの 20 件を1回なめるだけ（10 万件の比較）。日付の文字列の大小で比べる |
| ヘッダーで1つのデッキに絞った | そのデッキのノートだけで数える |
| 端末の日付をまたいでボードを開いたまま | 今の日付の描き直し（`DayWatcher`）で、範囲が1日ずれる |
| ◯ の割合の分母が 0（☆ だけ） | `—` |

## 6. テスト

### 6.1 ユニットテスト（ケースの表）

`tests/stats.test.ts`（today = `2026-09-30`）：

| # | 関数 | 入力 | 期待 |
| --- | --- | --- | --- |
| 1 | `dailyActivity` | 記録なし、30 日 | 30 要素、すべて 0、最初が `09-01`、最後が `09-30` |
| 2 | `dailyActivity` | 2 ノートが `09-30 ok`・`09-30 ng`・`09-29 hard` | `09-30` が total 2（good 1・again 1）、`09-29` が hard 1 |
| 3 | `dailyActivity` | `08-31 ok`（範囲の外）、`10-01 ok`（未来） | 数えない |
| 4 | `dailyActivity` | 休止中のノートの記録 | 数える |
| 5 | `dailyActivity` | `new` の記録 | `fresh` に数え、total にも入る |
| 6 | `summarizeActivity` | good 3・hard 1・again 0・fresh 5 | total 9、goodRate 0.75 |
| 7 | `summarizeActivity` | fresh だけ | goodRate null |
| 8 | `summarizeActivity` | `09-28`〜`09-30` に記録 | currentStreak 3 |
| 9 | `summarizeActivity` | `09-27`〜`09-29` に記録、今日なし | currentStreak 3 |
| 10 | `summarizeActivity` | `09-28` だけ（昨日なし、今日なし） | currentStreak 0 |
| 11 | `summarizeActivity` | 30 日すべて | currentStreak 30、activeDays 30 |
| 12 | `truncatedNotes` | 履歴 20 件で最古が `09-10`（範囲の初日 `09-01` より後） | 1 |
| 13 | `truncatedNotes` | 履歴 20 件で最古が `08-20` | 0（範囲の前から残っているので、範囲の中は欠けていない） |
| 14 | `truncatedNotes` | 履歴 19 件 | 0 |

### 6.2 手動での確認手順

1. 確認用の Vault で、数件のノートを ◯・△・✗・☆ で採点し、ボードの「復習の記録」の数字とグラフの今日の棒が合う
2. 採点を取り消すと、数字が戻る
3. ノートの `study-history` に過去の日付の記録を手で足し（昨日、一昨日）、続けている日数が増える
4. 履歴が 20 件あるノートを作り（最古を数日前に）、注記が出る
5. ヘッダーでデッキを絞ると、数字が変わる
6. iPad の分割表示とスマホの縦で、数字が折り返し、グラフの日付が重ならない
7. 5000 件のノートの Vault で、ボードの描き直しの時間が欄を足す前と変わらない（開発者ツールのパフォーマンスで比べる。デスクトップ）

## 7. 実装の手順（コミットの単位）

1. `stats.ts` とテスト
2. ボードの欄とグラフ（`StudyBoardView.ts`・`studyCardUI.ts`・CSS）
3. README

## 8. やらないこと・残るリスク

- 30 日より長い期間、外した・消したノートの記録（§3 の C を別の Issue で）
- 統計のコードブロック（`study-stats`）。要望があれば足す（ブロックの名前は増やせるが、増やした後は変えられない）
- デッキごとの比較、ステージごとの定着の推移
- 期間の設定
- リスク：毎日 ✗ を付け続けたノートなどは、30 日の中でも 20 件を超えた分が数えられない。注記で知らせる
- リスク：「◯ の割合」は記録を数えたもので、記憶の定着度の指標ではない（デッキのカードの「定着度」はステージから出す別の値）。README で区別して書く

## 9. 判断してほしい点

決定（2026-12-30）：すべて A（推奨案）で進める。

1. 統計の元データの置き場所
   - A（推奨）：置かない。直近 20 件の履歴から、直近 30 日を数える（§3）
   - B：data.json に日ごとの件数を足す（同期の衝突と、保存を止めているときの記録の欠けがある）
   - C：プラグインのフォルダに端末ごとのファイル（長い期間を数えられるが、同期されるかが環境による）
   - D：Vault の中のファイル（どの同期でも届くが、利用者が作っていないファイルが Vault に増える）
2. 期間
   - A（推奨）：30 日に固定
   - B：14 日・30 日・90 日を欄の中で切り替える（90 日は 20 件の限りで欠けやすい）
3. ◯ の割合の分母
   - A（推奨）：◯＋△＋✗（☆ は「まだ習っていない」なので保持の割合に入れない。`src/studyCurve/types.ts` の採点の考え方と同じ）
   - B：☆ も含めたすべての採点
