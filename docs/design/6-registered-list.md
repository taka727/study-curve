# #6 登録済みノートの一覧を見られるようにする：詳細設計

- Issue：#6 ／ 優先度：P3 ／ 前提：なし（#4 より先に入るなら文言は `TEXT` に置き、#4 で移す）

## 1. 目的と完了条件

ボードで、登録済みのノートを（今日の復習に出ていないものも、休止中のものも）一覧で見られるようにし、休止中のノートをそこから再開できるようにする。Dataview がなくても、どのノートが登録済みかを確かめられる。

完了条件：

1. ボードの末尾に「登録済みのノート（N件）」の欄がある。最初は閉じていて、見出しを押すと開く（キーボードの Enter・Space でも）
2. 開くと、ボードの上のデッキの絞り込みの範囲の登録済みのノートが出る。1行に、ノート名（押すと開く）・デッキ・ステージ・次回日・直近の手応え・休止中の印がある
3. 欄の中で、状態（すべて／遅延／今日まで／休止中）とステージ（すべて／S0〜S最大）で絞り込み、名前の一部で絞り込み、次回日・ステージ・名前・デッキの順で並べ替えられる
4. 休止中の行の「再開」で `study-suspended` が消え、通知 `{ノート名} の復習を再開しました` が出て、行から休止中の印が消える。休止していない行の「休止」で休止できる
5. デッキのカードの「休止 N」を押すと、欄が開き、そのデッキ・状態「休止中」で絞り込んだ一覧になる。欄の名前とステージの絞り込みは解除し、そのデッキの休止中のノートがすべて出る（並べ替えはそのまま）
6. 1000件以上のノートでも、欄を開いたときに最初の 100 件だけを描き、「さらに表示（残り N 件）」で 100 件ずつ足す。閉じているあいだは一覧を描かない
7. 欄を開いたまま採点・休止・再開をしても、開閉・絞り込み・並べ替え・表示件数が保たれる

## 2. 現状

- ボードの描画は `src/studyCurve/StudyBoardView.ts:130` の `render`。デッキのカード、今日の復習、これからの復習量、未登録のノートを順に描く。インデックスが変わるたびに全体を描き直す
- デッキの絞り込みは `src/studyCurve/StudyBoardView.ts:64` の `deckFilter`。ヘッダーの選択（`:187`）で変え、カード・今日の復習・予定・未登録の欄のすべてにかかる
- 休止中のノートは、デッキのカードの「休止 N」（`:338`）で件数が見えるだけ
- 休止と再開は、コマンド「このノートの復習を休止／再開」（`src/main.ts:243`）だけ。`setSuspended`（`src/studyCurve/studyMutator.ts:312`）を直接呼んでいて、採点などと同じノートごとの排他（`src/studyCurve/actions.ts:297` の `exclusive`）を通っていない。書き込んだ状態はキャッシュの反映を待ってから画面に出る
- 未登録のノートの欄は、絞り込みの入力のたびに欄の本文だけを描き直す（`:440`）。この欄も同じやり方にする

## 3. 方針

- ボードの末尾に、閉じた状態の欄として足す。タブにしない（ボードの構成を変えずに済み、開かなければ描画の負荷もない。スマホの狭い幅でもタブの切り替えが要らない）
- デッキの絞り込みはヘッダーのものを使う（欄の中にデッキの選択を重ねて持たない。ボードのほかの欄と同じ範囲になり、迷わない）
- 絞り込み・並べ替えは純粋関数 `selectRegistered` にし、ユニットテストで固める。新しいファイル `src/studyCurve/registeredList.ts`
- 状態（開閉、絞り込み、並べ替え、表示件数）はビューのフィールドに持つ（未登録の欄の `unregisteredFilter`・`openDirGroups` と同じ）。設定には保存しない
- 休止と再開は `StudyActions.setSuspended` を新しく作り、`exclusive` を通す。コマンドもこれを使うように変える（採点と同時に書いて、片方の変更を消さないため。書いた直後から画面に出るため）
- 大量のノートは、一覧を 100 件ずつに区切って描く（仮想スクロールは作らない。行の高さが幅で変わり、iPad で複雑になるため）

採らなかった方法：

- タブ（今日／登録済み）：ボードの描き方を大きく変える。開いているタブの保存も要る
- 欄の中に別のデッキの選択：ヘッダーと食い違ったときの扱いが要る
- 新しいコードブロック（`study-registered`）：Issue の範囲外。要望があれば別の Issue にする

## 4. 詳細

### 4.1 変更するファイル

| ファイル | 変更 |
| --- | --- |
| `src/studyCurve/registeredList.ts` | 新規。`RegisteredQuery`、`selectRegistered`、`registeredStatus`、`suspendedQuery`、`REGISTERED_PAGE_SIZE` |
| `src/studyCurve/StudyBoardView.ts` | 欄 `renderRegistered`、カードの「休止 N」を押せるように、ビューの状態 |
| `src/studyCurve/studyCardUI.ts` | 一覧の1行 `renderRegisteredRow`（ステージ・手応えの描き方は今の関数を使う） |
| `src/studyCurve/actions.ts` | `setSuspended`（排他、通知） |
| `src/studyCurve/studyMutator.ts` | `setSuspended` に `onWritten` の引数を足す |
| `src/main.ts` | コマンド「休止／再開」を `actions.setSuspended` に変える |
| `styles.css` | 欄・行・休止中の印・「さらに表示」 |
| `tests/registeredList.test.ts` | 新規 |
| `tests/actions.test.ts` | `setSuspended` の排他と通知 |
| `README.md`・`README.ja.md` | ボードの説明 |

### 4.2 型と関数（TypeScript のシグネチャ）

```ts
// src/studyCurve/registeredList.ts
export type RegisteredStatus = 'all' | 'overdue' | 'due' | 'suspended';
export type RegisteredSort = 'next' | 'stage' | 'name' | 'deck';

export interface RegisteredQuery {
	/** null ならすべてのデッキ（ボードのヘッダーの絞り込み） */
	deck: string | null;
	status: RegisteredStatus;
	/** null ならすべて。maxStage を指定したときは、それより大きいステージも含める */
	stage: number | null;
	/** ノート名の一部。大文字と小文字は区別しない。前後の空白は無視 */
	text: string;
	sort: RegisteredSort;
}

export const DEFAULT_REGISTERED_QUERY: Omit<RegisteredQuery, 'deck'>;
export const REGISTERED_PAGE_SIZE = 100;

/**
 * 1件の状態。休止中なら 'suspended'、予定日が今日より前なら 'overdue'、
 * 予定日が今日か未設定なら 'due'、それ以外は null（これから）
 */
export function registeredStatus(note: StudyNote, today: string): Exclude<RegisteredStatus, 'all'> | null;

/**
 * デッキのカードの「休止 N」から開くときの絞り込み。状態を 'suspended' にし、
 * 名前（text）を '' に、ステージ（stage）を null に戻す。並べ替え（sort）は query のまま。引数は変えない
 */
export function suspendedQuery(query: Omit<RegisteredQuery, 'deck'>): Omit<RegisteredQuery, 'deck'>;

/** 絞り込んで並べる。引数の配列は変えない */
export function selectRegistered(
	notes: readonly StudyNote[],
	query: RegisteredQuery,
	today: string,
	maxStage: number,
): StudyNote[];
```

並べ替えの規則（どれも最後はノート名、さらに同じならパスで並べ、結果を決まった順にする。名前の比較は `localeCompare(…, 'ja')`。今の一覧と同じ）：

| `sort` | 順 |
| --- | --- |
| `next` | 予定日が未設定のもの → 予定日の古い順。休止中は末尾にまとめ、その中も予定日の順 |
| `stage` | ステージの低い順 → 予定日の順 |
| `name` | ノート名の順 |
| `deck` | デッキ名の順 → 予定日の順 |

```ts
// src/studyCurve/actions.ts
/**
 * 休止・再開する。採点などと同じノートごとの排他を通す。処理中なら何もせず null（通知も出さない）。
 * 成功で true、失敗で false。通知はここで出す
 */
async setSuspended(note: Pick<StudyNote, 'filePath' | 'basename'>, suspended: boolean): Promise<boolean | null>;

// src/studyCurve/studyMutator.ts（引数を足す）
export async function setSuspended(app: App, filePath: string, suspended: boolean, onWritten?: OnWritten): Promise<void>;
```

```ts
// src/studyCurve/studyCardUI.ts
export interface RegisteredRowCallbacks {
	onOpen: (filePath: string) => void;
	/** 書けたら true。false なら行を押せる状態に戻す */
	onToggleSuspend: (note: StudyNote, suspended: boolean) => Promise<boolean>;
	isBusy?: (filePath: string) => boolean;
}
export function renderRegisteredRow(
	parent: HTMLElement,
	note: StudyNote,
	today: string,
	maxStage: number,
	callbacks: RegisteredRowCallbacks,
): HTMLElement;
```

ビューに足すフィールド：

```ts
private registeredOpen = false;
private registeredQuery: Omit<RegisteredQuery, 'deck'> = { ...DEFAULT_REGISTERED_QUERY };
private registeredShown = REGISTERED_PAGE_SIZE;
private registeredTimer: number | null = null; // 名前の絞り込みの間引き（150ms）。onClose で止める
```

### 4.3 処理の流れ

描画：

1. `render` の最後（`renderUnregistered` の後）で `renderRegistered(container, scoped, today, maxStage)`。`scoped` はヘッダーのデッキで絞ったノート（今の `render` の変数）。案内B（デッキもノートもない）のときは出さない（今の `return` の後なので出ない）
2. 見出し `登録済みのノート` と件数（`scoped.length`）。見出しは `role="button"`・`tabindex="0"`・`aria-expanded`。押すと `registeredOpen` を反転して、欄の本文だけを描き直す
3. 閉じていれば本文を描かない
4. 開いていれば、操作の行（状態・ステージ・並べ替えの選択、名前の入力）と、一覧を描く。一覧は `selectRegistered(scoped, { deck: null, ...registeredQuery }, today, maxStage)` の先頭 `registeredShown` 件。残りがあれば「さらに表示（残り N 件）」
5. 選択を変えたら `registeredShown` を `REGISTERED_PAGE_SIZE` に戻して本文を描き直す。名前の入力は 150ms で間引く（未登録の欄と同じ）。入力欄は描き直さない（フォーカスとカーソルを保つため、操作の行と一覧を別の要素にし、一覧だけを差し替える）
6. 「さらに表示」で `registeredShown += REGISTERED_PAGE_SIZE` して一覧だけを描き直す
7. インデックスの変化でボード全体を描き直しても、フィールドに持った状態で同じ表示に戻る。ヘッダーのデッキを変えたら `registeredShown` を戻す

休止中の件数から開く：

1. デッキのカードの「休止 N」を `button`（見た目は今の文字のまま）にする
2. 押すと `deckFilter` をそのデッキに、`registeredQuery` を `suspendedQuery(registeredQuery)`（状態を休止中にし、名前とステージの絞り込みを解除）、`registeredShown` を `REGISTERED_PAGE_SIZE`、`registeredOpen` を true にして `render`。欄までスクロールする（`scrollIntoView({ block: 'start' })`）。名前やステージの絞り込みが残っていると、件数のボタンで見えた休止中のノートの一部が一覧に出ないため
3. 名前の入力の間引き（`registeredTimer`）が残っていれば止める（止めないと、150ms 後に入力欄の古い文字で `text` を戻してしまう）。入力欄とステージの選択は `render` で `registeredQuery` の値から描くので、空と「すべてのステージ」で出る

再開・休止：

1. 行のボタンを押すと、行を処理中にする（`renderQueueRow` の `run` と同じ扱い。`setBusy`）
2. `actions.setSuspended(note, !note.suspended)`：`exclusive` で `setSuspended(app, path, suspended, onWritten)`。成功で通知 `TEXT.resumed(name)` か `TEXT.suspended(name)`、失敗で `TEXT.suspendFailed(reason)`
3. 書いた状態がインデックスに使われ、描き直しで行が新しい状態になる（行は無効のまま待つ。採点と同じ）
4. コマンド「このノートの復習を休止／再開」も 2 を呼ぶ。今の通知の文言は変えない

### 4.4 UI（文言、表示の条件、CSS、狭い幅とタッチ操作）

文言（`StudyBoardView.ts`・`studyCardUI.ts`・`actions.ts` の `TEXT` に足す）：

| キー | 文言 |
| --- | --- |
| `registeredHeading` | `登録済みのノート` |
| `statusAll`・`statusOverdue`・`statusDue`・`statusSuspended` | `すべて`・`遅延`・`今日まで`・`休止中` |
| `stageAll`・`stageOption(n)` | `すべてのステージ`・`S{n}` |
| `sortNext`・`sortStage`・`sortName`・`sortDeck` | `次回日の順`・`ステージの順`・`名前の順`・`デッキの順` |
| `nameFilter`（placeholder） | `ノート名で絞り込み` |
| `showMore(rest)` | `さらに表示（残り {rest} 件）` |
| `noMatch` | `条件に合うノートはありません。` |
| `suspendedBadge` | `休止中` |
| `resume`・`suspend`（aria-label） | `復習を再開`・`復習を休止` |
| `resumed(name)`・`suspended(name)` | `{name} の復習を再開しました`・`{name} の復習を休止しました`（今のコマンドの文言と同じ） |
| `suspendFailed(reason)` | `休止・再開に失敗しました：{reason}` |
| `suspendedCountLabel(n)`（カードのボタンの aria-label） | `休止中の {n} 件を一覧で見る` |

行：

- 左に、ノート名（`internal-link`）。下に、デッキ・ステージ（`S2/6`）・次回日（`3日遅れ・9/26(土)`、未設定なら `未スケジュール`）・手応えの点（`renderHistoryDots`）・休止中なら印
- 右に1つだけボタン：休止中なら再開（アイコン `play`）、そうでなければ休止（アイコン `pause`）。採点のボタンは出さない（今日の復習の欄と役割を分ける。今日の分はそちらで採点する）
- 休止中の行は文字を少し薄くする（`.study-curve-registered-row.is-suspended { color: var(--text-muted); }`）

CSS（クラスは `study-curve-registered-*`）：

- 操作の行は `display: flex; flex-wrap: wrap; gap: var(--size-4-2)`。520px 未満では選択と入力を1行に1つずつ、横幅いっぱいにする（今の `observeWidth` の幅のクラスを使う）
- 行は今の `study-curve-row` の見た目にそろえる（同じ余白と区切り線）。ボタンはタッチ操作の端末で今の行のボタンと同じ大きさ
- 見出しの開閉の印は、未登録の欄のフォルダと同じ `chevron-right`／`chevron-down`

### 4.5 設定とデータの互換性

- 設定は足さない。`data.json` の形は変わらない
- frontmatter は今の `study-suspended` だけを書く（休止で `true`、再開でキーを消す。今のコマンドと同じ）
- 表示の状態は保存しない。ボードを閉じて開き直すと、欄は閉じた状態に戻る

## 5. エッジケースとエラー処理

| 場面 | 扱い |
| --- | --- |
| 登録済みが0件（デッキはある） | 見出しに `0件`。開くと `条件に合うノートはありません。` |
| 5000件のノート | 閉じていれば一覧を描かない。開いても 100 件ずつ。`selectRegistered` は全件を並べ替える（5000件の並べ替えは数 ms） |
| 開いたまま、ほかの端末の同期で大量に変わる | 描き直しのたびに 100×ページ数の行を描き直す。ページ数を増やしたままにすると重くなるので、ヘッダーのデッキや選択を変えたら 100 に戻す |
| ステージが設定の間隔の数より大きい（間隔を減らした） | `S最大` に含める（ステージの絞り込み）。表示はノートの値のまま（`S8/6`。今の今日の復習と同じ） |
| 予定日が読めない（`study-next` が不正） | 未設定として扱う（`parseNextDate` が null）。状態は「今日まで」 |
| 再開したノートの予定日が過去 | そのまま。今日の復習に遅延として出る（予定日は書き換えない） |
| 休止・再開の途中で採点を押した | 同じノートは排他で、後から押した方は何もしない（処理中のまま） |
| 押したノートを、同期でほかの端末が先に再開していた | `study-suspended` を消すだけなので、結果は同じ。通知も同じ |
| 設定にないデッキ名のノート | 一覧に出る（デッキの絞り込みが「すべて」なら）。デッキの表記はノートの値 |
| 日本語以外のノート名、深いフォルダ | ノート名で並べる。同じ名前のノートが別のフォルダにあるときはパスで順を決める。行の `aria-label` にパスを入れて見分けられるようにする |
| ヘッダーのデッキの絞り込みが消えたデッキを指していた | 今の `render` が「すべて」に戻すので、欄もすべてのデッキになる |
| 欄で名前・ステージを絞り込んだまま、デッキのカードの「休止 N」を押した | 名前とステージの絞り込みを解除し、そのデッキの休止中の N 件がすべて出る。並べ替えはそのまま |
| 名前を入力した直後（150ms 以内）に「休止 N」を押した | 間引きを止めるので、入力した文字で絞り込み直さない |

## 6. テスト

### 6.1 ユニットテスト（ケースの表）

`tests/registeredList.test.ts`（today = `2026-09-20`、maxStage = 6）：

| # | 入力 | 期待 |
| --- | --- | --- |
| 1 | `registeredStatus`：休止中で予定日が過去 | `'suspended'`（休止が先） |
| 2 | `registeredStatus`：予定日 `09-19`・`09-20`・未設定・`09-21` | `'overdue'`・`'due'`・`'due'`・null |
| 3 | `deck: 'A'` | A のノートだけ |
| 4 | `status: 'suspended'` | 休止中だけ |
| 5 | `status: 'due'` | 今日・未設定・遅延（「今日まで」は遅延を含む） |
| 6 | `status: 'overdue'` | 遅延だけ。休止中の遅延は含めない |
| 7 | `stage: 2` | ステージ 2 だけ |
| 8 | `stage: 6`（最大） | 6 と 8 |
| 9 | `text: ' topic '`、名前 `Topic A`・`B` | `Topic A`（大文字と小文字を区別しない、前後の空白を無視） |
| 10 | `sort: 'next'` | 未設定 → 古い順 → 休止中（予定日の順） |
| 11 | `sort: 'stage'` | ステージの低い順、同じなら予定日の順 |
| 12 | `sort: 'deck'` | デッキ名の順、同じなら予定日の順 |
| 13 | `sort: 'name'`、同じ名前で別のフォルダ | 名前の順、同じならパスの順 |
| 14 | 引数の配列 | 変わらない |
| 15 | `suspendedQuery`：`{ status: 'due', stage: 2, text: 'topic', sort: 'name' }` | `{ status: 'suspended', stage: null, text: '', sort: 'name' }`。引数は変わらない |
| 16 | 15 の結果で `selectRegistered`（deck `A`）、A の休止中 3 件のうち、名前に `topic` を含むのは 1 件・ステージ 2 は 1 件 | 3 件（絞り込みが残っていたら 1 件以下になる） |

`tests/actions.test.ts`：

| # | 入力 | 期待 |
| --- | --- | --- |
| 17 | `setSuspended(note, false)` | `study-suspended` が消え、`{name} の復習を再開しました` が出る |
| 18 | `setSuspended(note, true)` | `study-suspended: true`、`{name} の復習を休止しました` |
| 19 | 同じノートを採点中に `setSuspended` | null、書かない、通知なし |
| 20 | 書き込みが例外 | false、`休止・再開に失敗しました：…` |

### 6.2 手動での確認手順

1. デッキを2つ、ノートを数件（休止中を含む）用意し、ボードの末尾の「登録済みのノート」を開く。行の内容が §4.4 のとおり
2. ヘッダーのデッキを変えると、件数と一覧が変わる
3. 状態・ステージ・並べ替え・名前の絞り込みを順に試す。名前の入力中にカーソルが飛ばない
4. 休止中の行の「再開」で、通知が出て行が変わる。今日の復習の欄に出る（予定日が今日以前なら）。もう一度「休止」で戻る
5. デッキのカードの「休止 N」で、そのデッキの休止中だけの一覧が開く。欄で名前とステージ（休止中のノートに当たらない値）を絞り込んだ状態から押しても、N 件がすべて出て、名前の入力欄が空、ステージが「すべてのステージ」になる
6. `npm run qa:vault` の Vault に 1500件の登録済みノートを用意し（作り方は確認用の Vault のスクリプトに従う）、欄を開く時間と「さらに表示」を iPad で確かめる。閉じているときにボードの描き直しが遅くならない
7. iPad の分割表示とスマホの縦で、操作の行が縦に積まれ、ボタンが押しやすい
8. 欄を開いたまま今日の復習で採点し、欄の開閉と絞り込みが保たれる

## 7. 実装の手順（コミットの単位）

1. `registeredList.ts` とテスト
2. 休止・再開を `StudyActions.setSuspended` に（`studyMutator.setSuspended` の `onWritten`、コマンドの差し替え、テスト）
3. ボードの欄と行（`StudyBoardView.ts`・`studyCardUI.ts`・CSS）
4. デッキのカードの「休止 N」から開く
5. README

## 8. やらないこと・残るリスク

- 一覧からの採点・明日に送る・外す（今日の復習の欄とコマンドでできる。行のボタンを増やすと狭い幅で押し間違えやすい）
- 一覧からまとめて再開・休止（要望があれば、#10 のまとめての処理と同じ仕組みで足す）
- 表示の状態の保存（ボードを開き直すと閉じる）
- 新しいコードブロック
- リスク：開いた状態で「さらに表示」を何度も押すと、描き直しのたびに行が多く、iPad で重くなる。ヘッダーや選択の変更で 100 に戻すほかは、件数の上限を設けない

## 9. 判断してほしい点

決定（2026-12-30）：すべて A（推奨案）で進める。

1. 置き場所
   - A（推奨）：ボードの末尾に閉じた欄として置く
   - B：ボードの上にタブ（今日／登録済み）を置く。一覧を広く使えるが、ボードの描き方を大きく変える
2. 行のボタン
   - A（推奨）：休止／再開の1つだけ
   - B：休止／再開に加えて「復習対象から外す」（確認つき）も置く。一覧から整理できるが、狭い幅で押し間違えやすい
