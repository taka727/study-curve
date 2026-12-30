# #7 ノートを開いたまま採点できる UI：詳細設計

- Issue：#7 ／ 優先度：P3 ／ 前提：なし

## 1. 目的と完了条件

登録済みのノートを開いているとき、ビューのヘッダーに ☆◯△✗ のボタンを出し、ノートを読みながら採点できるようにする。採点の後に次のノートへ進む流れを、ボードを経由せずにノートのビューの中で完結させる（スマホでボードが置き換わる問題を避ける）。

完了条件：

1. 登録済みのノートを Markdown のビュー（編集・閲覧のどちらのモードでも）で開くと、ヘッダーの右に ☆・✗・△・◯ のボタンが出る。登録していないノート、Canvas、PDF には出ない
2. ボタンのツールチップ（と `aria-label`）は `☆ 初見` などの採点の表記。押すと、ボードやコマンドと同じ採点（通知、「取り消す」のボタン、チェックを外す設定）になる
3. 採点の処理中は、そのビューのボタンを押しても何もしない（二重に記録しない）
4. 設定「ノートのヘッダーに採点のボタンを出す」で出し入れでき、切り替えるとすぐに開いているすべてのビューに反映される
5. 設定「採点したら次のノートを開く」が ON で、採点したノートが今日の復習に入っていたら、同じタブで今日の復習の次のノートを開く。次がなければ `今日の復習はこれで終わりです` と通知して、そのノートのまま
6. 次の場面で、ボタンが残ったり重複したりしない：タブの切り替え、同じタブでの別のノートへの移動、タブを閉じる、分割、ポップアウトのウィンドウ、ノートの登録・解除（ボードやコマンドから）、名前の変更、プラグインの無効化
7. Obsidian 1.7.2 の API だけで動く

## 2. 現状

- 採点は、ボード（`src/studyCurve/StudyBoardView.ts:107` の `handleGrade`）、`study-today` ブロック（`src/studyCurve/StudyTodayBlock.ts:64`）、コマンド `grade-*`（`src/main.ts` の `grades` のループ）からできる。iPad では、コマンドを使うにはコマンドパレットを開く
- 「採点したら次のノートを開く」（`autoAdvance`）はボードだけ。ボードと同じタブ（`openLinkText(path, '', false)`）で開くので、スマホではボードが次のノートに置き換わる（README の「モバイル」に記載）
- 次のノートの選び方は `handleGrade` の中にある（採点したノートと処理中のノートを除いた先頭）

## 3. 方針

- ヘッダーのボタンは `ItemView.addAction(icon, title, callback)`（1.1.0）で足す。`MarkdownView` は `ItemView` を継承しているので使える。本文の中に要素を差し込む方法は採らない（エディタと閲覧のモードの DOM に触れ、テーマやほかのプラグインと干渉しやすい）
- アイコンは Lucide の `star`（☆）、`x`（✗）、`triangle`（△）、`circle`（◯）。ヘッダーのほかのボタンと同じ見た目と大きさになり、テーマの色に従う。記号の文字を入れる方法は、フォントで幅や高さがそろわない
- ボタンの出し入れは、新しいクラス `NoteGradeActions`（`Component` を継承）に集める。「開いているすべての Markdown のビューについて、出すべきかを決めて、今の状態と違えば付け直す」という1つの関数（`sync`）だけで状態を合わせる。イベントごとに差分を考えない（取りこぼしても次のイベントで正しくなる）
- 採点は `StudyActions.grade` を使う（ボード・コマンドと同じ排他と通知）
- 次のノートの選び方は純粋関数 `nextQueueItem` にし、ボードと共用する

採らなかった方法：

- ステータスバーのボタン：モバイルにステータスバーがない
- エディタのツールバー（モバイルのツールバーの設定）：使う人が自分で設定する Obsidian の機能で、プラグインからは足せない
- 本文の上に帯を差し込む：§3 の理由。スマホでヘッダーに出ない場合の代わりとして §9 に残す

## 4. 詳細

### 4.1 変更するファイル

| ファイル | 変更 |
| --- | --- |
| `src/studyCurve/NoteGradeActions.ts` | 新規。ヘッダーのボタンの出し入れと採点 |
| `src/studyCurve/reviewQueue.ts` | `nextQueueItem` |
| `src/studyCurve/StudyBoardView.ts` | `handleGrade` の次のノートの選び方を `nextQueueItem` に |
| `src/main.ts` | `NoteGradeActions` を `addChild` |
| `src/settings.ts` | 設定 `showNoteGradeButtons`、`autoAdvance` の説明 |
| `styles.css` | 処理中のボタン |
| `tests/reviewQueue.test.ts` | `nextQueueItem` |
| `tests/noteGradeActions.test.ts` | 新規。出すべきかの判定 `gradeButtonsFor` |
| `tests/settings.test.ts`・`tests/settingDefinitions.test.ts` | 設定の項目 |
| `README.md`・`README.ja.md` | コマンドの説明（ホットキーの代わり）、設定、モバイルの注意の書き換え |

### 4.2 型と関数（TypeScript のシグネチャ）

```ts
// src/studyCurve/reviewQueue.ts
/**
 * 採点した後に開く次のノート。queue（採点の前に作った今日の復習）から、採点したノートと
 * 処理中のノートを除いた先頭。なければ null
 */
export function nextQueueItem(
	queue: readonly QueueItem[],
	gradedPath: string,
	isBusy: (filePath: string) => boolean,
): QueueItem | null;
```

```ts
// src/studyCurve/NoteGradeActions.ts

/** ヘッダーに出すボタンの順（左から）。ボードの行と同じ */
export const HEADER_GRADES: readonly Grade[] = ['fresh', 'again', 'hard', 'good'];
export const GRADE_ICONS: Record<Grade, string> = { fresh: 'star', again: 'x', hard: 'triangle', good: 'circle' };

/**
 * そのビューにボタンを出すか。出すならそのノートのパス、出さないなら null。
 * Obsidian に依存しない判定だけを切り出す（テストで固める）
 */
export function gradeButtonsFor(
	filePath: string | null,
	enabled: boolean,
	isEnrolled: (filePath: string) => boolean,
): string | null;

interface Attached {
	/** ボタンを付けたときのノートのパス。ビューのファイルが変わったら付け直す */
	filePath: string;
	buttons: HTMLElement[];
}

export class NoteGradeActions extends Component {
	private attached = new Map<MarkdownView, Attached>();
	constructor(private plugin: StudyCurvePlugin) { super(); }
	onload(): void;   // イベントの登録と最初の sync
	onunload(): void; // すべてのボタンを外す
	/** 開いているすべての Markdown のビューの状態を合わせる */
	sync(): void;
	private attach(view: MarkdownView, filePath: string): void;
	private detach(view: MarkdownView): void;
	private onClick(view: MarkdownView, filePath: string, grade: Grade): Promise<void>;
}
```

```ts
// src/settings.ts（StudyCurveSettings に足す）
/** 登録済みのノートのビューのヘッダーに ☆◯△✗ を出すか（#7） */
showNoteGradeButtons: boolean; // 既定 true
```

### 4.3 処理の流れ

ライフサイクル：

| きっかけ | 呼ぶもの | 理由 |
| --- | --- | --- |
| `onload`（`workspace.onLayoutReady` の後） | `sync()` | 起動時に開いているノート |
| `workspace.on('layout-change')` | `sync()` | タブを開く・閉じる・分割・移動、ポップアウト、遅延して読み込まれたビュー（1.7.2 の deferred view）の読み込み |
| `workspace.on('file-open')` | `sync()` | 同じタブで別のノートに移った |
| `workspace.on('active-leaf-change')` | `sync()` | タブの切り替え（上の2つで足りない場合の保険。`sync` は軽い） |
| `plugin.onIndexChange` | `sync()` | 登録・解除・名前の変更（インデックスが変わる）、設定の保存（`saveSettings` がインデックスを捨てて描き直しを頼む） |
| `onunload`（プラグインの無効化・更新・Obsidian の終了） | すべて `detach` | 残ったボタンを押しても何も起きないようにする |

`sync()`：

1. `const views = workspace.getLeavesOfType('markdown').map((leaf) => leaf.view).filter((view) => view instanceof MarkdownView)`。遅延しているタブ（`leaf.isDeferred`）の `view` は `MarkdownView` ではないので飛ぶ（読み込まれたときに `layout-change` が来る）
2. 登録済みのパスの集合を、インデックス（`plugin.getIndex().notes`）から1回だけ作る
3. `attached` にあって `views` にないビュー（閉じた）は、`attached` から消すだけ（DOM はビューと一緒に消えている）
4. 各ビューについて `want = gradeButtonsFor(view.file?.path ?? null, settings.showNoteGradeButtons, (p) => paths.has(p))`
   - `want === null` で付いていれば `detach`
   - `want !== null` で、付いていない、または付いたときのパスと違えば、`detach` してから `attach(view, want)`
5. `attach`：`HEADER_GRADES` の逆順に `view.addAction(GRADE_ICONS[g], GRADE_LABELS[g], () => void this.onClick(view, want, g))`（`addAction` はボタンをヘッダーのボタンの左端に足すので、逆順に足すと左から ☆✗△◯ になる。§6.2 で確かめる）。各ボタンに `study-curve-header-grade` と `study-curve-header-grade-${g}` を付ける
6. `detach`：ボタンを `el.remove()` し、`attached` から消す

採点（`onClick`）：

1. `view.file?.path !== filePath`（ボタンを付けた後にビューのファイルが変わっていて、まだ `sync` が走っていない）なら何もしない
2. `plugin.actions.isBusy(filePath)` なら何もしない（ボタンは処理中の見た目のまま）
3. そのビューのボタンに `is-busy` を付ける
4. 次のノートの候補のために、採点の前に `const queue = plugin.getDueQueue()` を取る（採点の後はインデックスがまだ古く、候補の計算がボードと同じ問題になる）
5. `const result = await plugin.actions.grade(filePath, grade)`
6. `result` が null（処理中で無視、または失敗。通知は `grade` が出す）なら `is-busy` を外して終わる
7. `settings.autoAdvance` が ON で、`queue` に `filePath` が入っていたら、`nextQueueItem(queue, filePath, isBusy)` を開く
   - あれば `view.leaf.openFile(file)`（同じタブ。ノートを読みながら次に進むため。ボードを経由しない）
   - なければ通知 `今日の復習はこれで終わりです`
   - 今日の復習に入っていなかったノート（先取りで読んで採点した）なら、次へ進まない
8. `is-busy` は、描き直し（`onIndexChange` → `sync`）でボタンを付け直すか、次のノートに移ったときに消える。同じノートのままなら、`sync` でパスが同じなので付け直されないため、7 の後に外す

### 4.4 UI（文言、表示の条件、CSS、狭い幅とタッチ操作）

文言：

| キー | 文言 |
| --- | --- |
| ボタンのツールチップ | `GRADE_LABELS`（`☆ 初見`・`✗ 忘れた`・`△ あいまい`・`◯ 覚えてた`）。#4 の後は英語にもなる |
| `queueFinished` | `今日の復習はこれで終わりです` |
| `showNoteGradeButtonsName`（設定） | `ノートのヘッダーに採点のボタンを出す` |
| `showNoteGradeButtonsDesc` | `登録済みのノートを開いているとき、ヘッダーに ☆✗△◯ のボタンを出す。押すと、ボードと同じように採点する。` |
| `autoAdvance` の説明（変える） | `復習ボードかノートのヘッダーで ☆◯△✗ を押した直後に、今日の復習の次のノートを開く。ノートのヘッダーで押したときは、そのタブで開く。` |

CSS：

```css
.study-curve-header-grade.is-busy {
	opacity: 0.4;
	pointer-events: none;
}
```

- 色は付けない（ヘッダーのほかのボタンと同じ）。ボードの行の色分けは、ヘッダーでは目立ちすぎる
- タッチ操作の端末で、ヘッダーのボタンの大きさは Obsidian の既定のまま（`clickable-icon`）
- 狭い幅で、ヘッダーのボタンが多いときは Obsidian がタイトルを省略する。4つ足すとタイトルが短くなる（§8）

### 4.5 設定とデータの互換性

- 項目 `showNoteGradeButtons` を足すだけなので、移行は要らない。`normalizeSettings` に `take('showNoteGradeButtons', isBoolean, defaults.showNoteGradeButtons)` を足す
- 設定画面は「復習間隔」の見出しの「採点したら次のノートを開く」の下に置く（`toggleRow` の `key` の型に足す）
- frontmatter は採点で今までどおり書くだけ。新しいキーはない

## 5. エッジケースとエラー処理

| 場面 | 扱い |
| --- | --- |
| 同じノートを2つのタブで開いている | 両方に付く。片方で押すと、もう片方は処理中の判定（`isBusy`）で何もしない |
| 登録済みのノートを開いたまま、ボードから外した | インデックスが変わり `sync` で外れる |
| 開いたまま登録した | `sync` で付く |
| 名前を変えた、フォルダごと移動した | インデックスが変わり、新しいパスで付け直す。`onClick` の 1 で古いパスの押下は無視 |
| ノートを消した | タブが閉じる（または空になる）。`layout-change` で外れる |
| 押した後、採点が終わる前に同じタブで別のノートに移った | 採点は前のノートに記録する。次のノートへは進まない（`view.file` が変わっていたら 7 をしない） |
| 採点した後に次のノートを開くのに失敗した | `openFile` の例外は `TEXT.openNoteFailed`（`main.ts` の今の文言）で通知 |
| 休止中のノート | 出す（コマンドの `grade-*` と同じく採点できる）。今日の復習には入っていないので、次へは進まない |
| 直前総ざらいの期間中のデッキ | 今日の復習に全件が入るので、次へ進む |
| `dailyLimit` で今日の復習が切られている | 採点の前の `getDueQueue()` は上限で切った一覧なので、上限の中の次へ進む |
| ポップアウトのウィンドウ | `getLeavesOfType` はポップアウトのタブも返す。`addAction` はそのウィンドウの DOM に付く |
| 閲覧モード、ソースモード、ライブプレビュー | どれも同じ `MarkdownView` のヘッダー |
| Obsidian のヘッダーを隠すテーマ、スニペット | ボタンも見えない。設定を OFF にしなくてよい（何も起きない） |
| プラグインを無効にした | `onunload` で外す。`Component` の `registerEvent` は自動で外れる |
| 設定の保存を止めている（新しい版の設定） | 切り替えはこの起動の間は効く（今のほかの設定と同じ） |

## 6. テスト

### 6.1 ユニットテスト（ケースの表）

`tests/reviewQueue.test.ts`：

| # | 入力 | 期待 |
| --- | --- | --- |
| 1 | queue = [A, B, C]、graded = A | B |
| 2 | graded = B（先頭でない） | A（先頭から探す。ボードと同じ） |
| 3 | B が処理中、graded = A | C |
| 4 | queue = [A]、graded = A | null |
| 5 | queue が空 | null |

`tests/noteGradeActions.test.ts`：

| # | 入力 | 期待 |
| --- | --- | --- |
| 6 | パス `Notes/A.md`、ON、登録済み | `Notes/A.md` |
| 7 | OFF | null |
| 8 | 登録していない | null |
| 9 | パスが null（ファイルのないビュー） | null |
| 10 | `HEADER_GRADES` と `GRADE_ICONS` | 4つの採点がすべてあり、順は ☆✗△◯ |

`tests/settings.test.ts`：`showNoteGradeButtons` がない → true、`'yes'` → true と `resetKeys`。`tests/settingDefinitions.test.ts`：欄の名前に足す。

`NoteGradeActions` の `sync` は Obsidian の `Workspace` と DOM に依存するので、ユニットテストにしない（判定は `gradeButtonsFor` に出してある）。手動で §6.2 を確かめる。

### 6.2 手動での確認手順

デスクトップ（Mac か Windows）・iPad・スマホで、それぞれ行う。

1. 登録済みのノートを開き、ヘッダーに左から ☆✗△◯ が出る。ツールチップ（デスクトップ）が採点の表記
2. 登録していないノート・Canvas・PDF・ボードには出ない
3. ◯ を押すと、ボードと同じ通知（「取り消す」つき）が出る。通知の「取り消す」で戻る
4. 今日の復習に入っているノートで押すと、同じタブで次のノートが開く。最後のノートで押すと「今日の復習はこれで終わりです」
5. 今日の復習に入っていないノートで押すと、移らない
6. 「採点したら次のノートを開く」を OFF にすると、移らない
7. 「ノートのヘッダーに採点のボタンを出す」を OFF にすると、開いているすべてのタブからすぐに消え、ON で戻る
8. タブを3つ開いて切り替え、分割し、閉じ、ポップアウトのウィンドウに移す。どの場面でもボタンが重複せず、登録済みのノートにだけ付いている
9. 開いたまま、ボードから外す・コマンドで登録する・名前を変える。ボタンが付いたり外れたりする
10. 押してすぐにもう一度押しても、記録は1回
11. プラグインを無効にすると、すべてのボタンが消える。有効に戻すと付く
12. Obsidian を再起動して、裏のタブ（遅延して読み込まれるタブ）を開いたときに付く
13. **スマホ**：ヘッダーにボタンが出るか、タイトルがどこまで省略されるかを確かめる（§8、§9 の 3）。コマンド「今日の復習を始める」で最初のノートを開き、ヘッダーのボタンだけで最後まで進める

## 7. 実装の手順（コミットの単位）

1. `nextQueueItem` とテスト。ボードの `handleGrade` をこれに変える（動きは変えない）
2. 設定 `showNoteGradeButtons`（型・既定値・整える処理・設定画面・テスト）と `autoAdvance` の説明
3. `NoteGradeActions`（`gradeButtonsFor` のテスト、`main.ts` の `addChild`、CSS）
4. README（コマンドの節のホットキーの説明、設定、モバイルの注意）

## 8. やらないこと・残るリスク

- ヘッダーに「明日に送る」「取り消す」を出すこと（ボタンが増えるとタイトルが読めなくなる。取り消しは通知のボタンで足りる）
- 本文の中のボタン、フローティングのボタン
- 次のノートを新しいタブで開く選択肢
- リスク：スマホでは、ヘッダーのボタンが多いとノートのタイトルがほとんど見えなくなる。Obsidian のモバイルのヘッダーの描き方は版で変わることがあり、実機で確かめるまで分からない（§6.2 の 13）
- リスク：`addAction` がボタンを足す位置（左端か右端か）は型定義に書かれていない。逆なら足す順を変えるだけ
- リスク：ほかのプラグインもヘッダーにボタンを足していると、並びがそのプラグインと混ざる

## 9. 判断してほしい点

決定（2026-12-30）：すべて A（推奨案）で進める。

1. 設定の既定値
   - A（推奨）：ON。iPad やスマホの人が設定を探さずに使える。登録済みのノートにしか出ない
   - B：OFF。更新しただけで見た目が変わらない
2. 採点の後に開く次のノートの範囲
   - A（推奨）：今日の復習の全体（コマンド「今日の復習を始める」とステータスバーの件数と同じ）
   - B：採点したノートと同じデッキの中だけ（デッキごとに集中したい人向け。ボードのデッキの絞り込みとは連動しない）
3. ボタンの見た目
   - A（推奨）：Lucide のアイコン（`star`・`x`・`triangle`・`circle`）。ヘッダーのほかのボタンとそろう
   - B：記号の文字（☆✗△◯）。ボードと同じ字形だが、フォントで大きさと位置がそろわない
4. 「採点したら次のノートを開く」の設定
   - A（推奨）：ボードと同じ設定を使う（`autoAdvance`）。説明を書き換える
   - B：ヘッダー用に別の設定を足す。ボードでは開かず、ヘッダーでは開く、などを分けられるが、設定が増える
