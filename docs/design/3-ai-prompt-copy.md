# #3 「AI 用のプロンプトをコピー」コマンドを追加する：詳細設計

- Issue：#3 ／ 優先度：P3 ／ 前提：なし

## 1. 目的と完了条件

プラグインは通信せずに、開いているノートの内容から復習ノートの本文を、使う人が好きな生成 AI（ChatGPT、Claude など）に作ってもらえるようにする。プラグインがするのは、指示文とノートの本文をまとめてクリップボードに入れることだけ。

完了条件：

1. コマンド「AI 用のプロンプトをコピー」（ID `copy-ai-prompt`）が、アクティブな Markdown ファイルがあるときだけコマンドパレットに出る
2. 実行すると、指示文のテンプレートの `{{title}}` をノートの名前に、`{{content}}` をノートの本文（frontmatter を除く）に置き換えた文字列がクリップボードに入り、`{ノート名} の AI 用のプロンプトをコピーしました` と通知が出る
3. コピーに失敗したら `AI 用のプロンプトのコピーに失敗しました：{エラーの内容}` と通知が出る（クリップボードの内容は変わらない）
4. 内蔵の指示文は、問いを 3〜5 個と覚えるべき OK 行を、内蔵の型（`SELF_CHECK_SECTION`・`ANSWER_HEADING`・OK／なぜ の行。「復習ノートを作成」の型と同じ）で、Markdown だけで返すよう指示する
5. 設定「AI 用のプロンプトの指示文」（`aiPromptTemplate`）で指示文を書き換えられる。空欄なら内蔵の指示文を使う。`{{content}}` を書かなければ、本文は末尾に付く
6. 設定の版（`SETTINGS_VERSION`）は 1 のまま。保存値に `aiPromptTemplate` がなくても、文字列でなくても読み込める
7. README（英語・日本語）に、使い方の流れ（コピー → AI に貼る → 返ってきた Markdown をノートに貼る）と、本文が AI のサービスに送られることの注意がある
8. iPad で、コマンドパレットから実行してクリップボードに入ることを手で確かめる（§6.2。ユニットテストでは確かめられない）

## 2. 現状

- 生成 AI で復習ノートを作る方法は、ガイドに指示文の例として載せている（`docs/guide/review-notes.ja.md:146`）。使う人が、指示文・内蔵の型・ノートの本文を自分で1つにまとめて貼る必要がある
- 内蔵の型は `src/studyCurve/noteFile.ts:42` の `DEFAULT_NOTE_TEMPLATE`（`SELF_CHECK_SECTION` と `ANSWER_HEADING` から組み立てる）
- frontmatter の範囲の判定は `src/studyCurve/checkboxes.ts:75` の `frontmatterLength`（`splitLines` と組で使う。CRLF にも対応）がある
- 設定は `src/settings.ts:92` の `StudyCurveSettings`、整える処理は `src/settings.ts:165` の `normalizeSettings`。「復習ノート」の見出しの欄は `src/settings.ts:548` から

## 3. 方針

- 指示文の組み立ては、Obsidian に依存しない純粋関数として新しいファイル `src/studyCurve/aiPrompt.ts` に置き、`tests/aiPrompt.test.ts` で固める（`noteFile.ts` と同じやり方）
- 内蔵の型は `DEFAULT_NOTE_TEMPLATE` をそのまま埋め込む。型を二重に持たないため（#4 で型を言語で切り替えるときも、1か所で済む）
- 置き換えは `renderTemplate`（`noteFile.ts:142`）と同じく1回の走査で行う。本文に `{{title}}` と書かれていても、もう一度展開しない
- 設定の保存値の既定は空の文字列にし、空なら内蔵の指示文を使う。内蔵の指示文の全文を既定値にすると、どれかの設定を保存した時点で data.json に全文が書き込まれ、あとで内蔵の指示文を直したとき（#4 の言語の切り替えを含む）に、書き換えていない人にも届かなくなるため
- 本文は、エディタで開いていればエディタの今の内容（`MarkdownView.getViewData()`）を使う。保存の前の入力も含めるためと、クリップボードへの書き込みを、ファイルの読み込みを待たずに（コマンドを実行した操作の直後に）行うため（iPad の WebView は、操作から時間がたった書き込みを拒むことがある）。開いていなければ `vault.cachedRead`
- クリップボードは `navigator.clipboard.writeText`。Electron の `clipboard` は使わない（モバイルで動かない）

採らなかった方法：

- プラグインから AI の API を呼ぶ：API キーの管理、利用料金、審査での外部通信の申告が要る（Issue に記載）
- 設定「復習ノートのテンプレート」のファイルを型に使う：テンプレートには `{{deck}}`・`{{date}}` や独自の frontmatter が入っていて、AI に渡すと崩れやすい。型を変えたい人は、指示文の設定に型ごと書ける

## 4. 詳細

### 4.1 変更するファイル

| ファイル | 変更 |
| --- | --- |
| `src/studyCurve/aiPrompt.ts` | 新規。内蔵の指示文、本文の取り出し、組み立て |
| `src/main.ts` | コマンド `copy-ai-prompt` と、本文を読んでクリップボードに入れる処理 |
| `src/settings.ts` | 設定 `aiPromptTemplate`（型、既定値、`normalizeSettings`、「復習ノート」の見出しのテキストエリア） |
| `styles.css` | テキストエリアの欄を横幅いっぱいにするクラス |
| `tests/aiPrompt.test.ts` | 新規 |
| `tests/settings.test.ts` | `aiPromptTemplate` の整える処理のケース |
| `tests/settingDefinitions.test.ts` | 「復習ノート」のグループの欄の名前に足す |
| `README.md`・`README.ja.md` | コマンドと設定の表、使い方の流れ、プライバシーの項 |

### 4.2 型と関数（TypeScript のシグネチャ）

```ts
// src/studyCurve/aiPrompt.ts

/** 内蔵の指示文。{{title}} と {{content}} を buildAiPrompt で置き換える。内蔵の型は DEFAULT_NOTE_TEMPLATE */
export const DEFAULT_AI_PROMPT_TEMPLATE: string;

export interface AiPromptNote {
	/** ノートの名前（TFile.basename） */
	title: string;
	/** ノートの全文（frontmatter を含む） */
	text: string;
}

/**
 * ノートの全文から frontmatter を除いた本文。前後の空行を除き、改行は LF にそろえる。
 * 閉じていない frontmatter（--- が1つだけ）は本文として扱う（frontmatterLength と同じ判定）
 */
export function noteBody(text: string): string;

/**
 * 指示文のテンプレートに、ノートの名前と本文を埋めた文字列を返す。
 * template が空（空白だけを含む）なら DEFAULT_AI_PROMPT_TEMPLATE を使う。
 * {{title}}・{{content}}（中括弧の内側の空白は許す）を1回の走査で置き換える。
 * テンプレートに {{content}} がなく、本文が空でなければ、空行を1つ挟んで末尾に本文を付ける
 */
export function buildAiPrompt(template: string, note: AiPromptNote): string;
```

```ts
// src/settings.ts（StudyCurveSettings に足す）
/** 「AI 用のプロンプトをコピー」の指示文。空なら内蔵の指示文（#3） */
aiPromptTemplate: string;
// DEFAULT_SETTINGS.aiPromptTemplate = ''
```

```ts
// src/main.ts（StudyCurvePlugin に足す）
/** コマンド「AI 用のプロンプトをコピー」（#3）。結果は通知で知らせる */
private copyAiPrompt(file: TFile): Promise<void>;
```

内蔵の指示文（`DEFAULT_AI_PROMPT_TEMPLATE`。`<内蔵の型>` には `DEFAULT_NOTE_TEMPLATE` が入る）：

```text
この内容から、読む前に答える問いを3〜5個と、覚えるべきOK行を作って。次のMarkdownの型で返して。

- 問いは「✅ 思い出せるか」の「例1」「例2」…の位置に、太字の見出しに続けて書く。問いの数に合わせて例を増やす
- 問いには答えを書かない。定義をそのまま聞くのではなく、場面から答えを選ぶ問いにする
- 「🎯 答え合わせ」の OK 行は1〜2行。言えたかどうかを判定する語を太字にする
- 「なぜ」は1行
- 判定表と見出しは型のまま変えない
- frontmatter（--- で囲んだ部分）は書かない
- 返すのは Markdown だけにする。前置き、説明、コードブロックの囲み（```）は付けない

型（ここから）
<内蔵の型>
型（ここまで）

タイトル：{{title}}

内容（ここから）
{{content}}
内容（ここまで）
```

- 型も本文も Markdown なので、コードブロックで囲まずに「（ここから）」「（ここまで）」の行で区切る。本文に ``` があってもコードブロックの囲みが崩れない
- 内蔵の型の `# {{title}}` も、1回の走査で同じくノートの名前になる

### 4.3 処理の流れ

1. `checkCallback`：`workspace.getActiveFile()` が null か、拡張子が `md` でなければ false。そうでなければ true（実行時は `copyAiPrompt(file)`）。登録済みかどうかは問わない（登録前のメモから作ることが多いため）
2. `copyAiPrompt(file)`
   1. アクティブな `MarkdownView` の `file` が対象と同じなら `view.getViewData()`、そうでなければ `await vault.cachedRead(file)` で全文を得る
   2. `buildAiPrompt(settings.aiPromptTemplate, { title: file.basename, text })`
   3. `await navigator.clipboard.writeText(prompt)`
   4. 成功：`noteBody(text) === ''` なら `TEXT.aiPromptCopiedEmpty(name)`、そうでなければ `TEXT.aiPromptCopied(name)` を通知
   5. 例外（読み込み・`navigator.clipboard` がない・書き込みの拒否）：`TEXT.aiPromptFailed(errorMessage(error))` を通知
3. 本文が空でもコピーする（教材を AI の画面に直接貼る使い方があるため）。通知で空だったことを知らせる

### 4.4 UI（文言、表示の条件、CSS、狭い幅とタッチ操作）

文言（`src/main.ts` と `src/settings.ts` の先頭の `TEXT` に足す）：

| キー | 文言 |
| --- | --- |
| `copyAiPrompt`（コマンド名） | `AI 用のプロンプトをコピー` |
| `aiPromptCopied(name)` | `{name} の AI 用のプロンプトをコピーしました` |
| `aiPromptCopiedEmpty(name)` | `{name} の AI 用のプロンプトをコピーしました（本文は空です）` |
| `aiPromptFailed(reason)` | `AI 用のプロンプトのコピーに失敗しました：{reason}` |
| `aiPromptName`（設定） | `AI 用のプロンプトの指示文` |
| `aiPromptDesc`（設定） | `「AI 用のプロンプトをコピー」で使う指示文。空欄なら内蔵の指示文を使います。{{title}} はノートの名前、{{content}} は本文（frontmatter を除く）に置き換わります。{{content}} がなければ、本文は末尾に付きます。` |
| `aiPromptFill`（ボタンのツールチップ） | `内蔵の指示文を書き込む` |
| `aiPromptChanged`（通知） | `確認のあいだに指示文が同期で変わったため、上書きしませんでした。新しい指示文を確かめてから、もう一度押してください` |

設定の欄：

- 「復習ノート」の見出しの末尾（「復習ノートのテンプレート」の下）に置く
- `addTextArea`。プレースホルダーは内蔵の指示文の全文（空欄のときに何が使われるかを見せる）。8行。入力のたびに保存する（ほかの欄と同じ）。保存する値は前後の空白も含めてそのまま（空かどうかは `trim()` で判定）
- 右に `addExtraButton`（アイコン `file-input`、ツールチップ `内蔵の指示文を書き込む`）。押すと内蔵の指示文をテキストエリアに入れて保存する。少しだけ直したい人が、全文を打ち直さずに済むように。内蔵の指示文に戻したいときは欄を空にする
- 欄に自分で書いた指示文（空でも内蔵の指示文と同じでもない）があるときは、確認（赤）を出してから入れる。確認を開いた時点の値を覚えておき、確定したときに同期で値が変わっていたら上書きせず `aiPromptChanged` を通知する（同期で届いた指示文を消さないため）
- 行に `study-curve-setting-textarea` を付け、説明と入力欄を縦に積んで、テキストエリアを横幅いっぱいにする（設定画面は狭い幅でも横に並べると入力欄が細くなるため、幅によらず縦に積む）

```css
.study-curve-setting-textarea {
	flex-wrap: wrap;
}
.study-curve-setting-textarea .setting-item-control {
	flex-basis: 100%;
	align-items: flex-start;
}
.study-curve-setting-textarea textarea {
	width: 100%;
	min-height: 12em;
	font-family: var(--font-monospace);
}
```

### 4.5 設定とデータの互換性

- 項目を足すだけなので、`settingsMigration.ts` の先頭の規則どおり移行は要らない。`SETTINGS_VERSION` は 1 のまま
- `normalizeSettings` に `aiPromptTemplate: take('aiPromptTemplate', isString, defaults.aiPromptTemplate)` を足す。保存値にない（この版より前の設定）なら既定値で補い、`resetKeys` に数えない。文字列でなければ既定値にして `resetKeys` に入れる
- この版の後に古い版へ戻しても、古い版の `normalizeSettings` は知らないキーを残すので、`aiPromptTemplate` は消えない
- frontmatter には何も書かない

## 5. エッジケースとエラー処理

| 場面 | 扱い |
| --- | --- |
| frontmatter だけのノート、空のノート | 本文は空。コピーして「本文は空です」と知らせる |
| 閉じていない frontmatter（先頭の `---` だけ） | 本文として扱う（`frontmatterLength` と同じ） |
| CRLF の改行のノート | 本文の改行を LF にそろえる（指示文は LF なので、混ざらないように） |
| 本文に `{{title}}`・`{{content}}`・`$&` がある | そのまま残す（1回の走査で、置き換えは関数で行う） |
| テンプレートに `{{content}}` がない | 本文を空行1つの後に付ける。本文が空なら何も付けない |
| テンプレートに `{{content}}` が2つ | どちらも置き換える |
| テンプレートが空白だけ | 内蔵の指示文 |
| 日本語以外のファイル名、深いフォルダ | 名前は `basename`（拡張子なし）。パスは入れない |
| 大きなノート | 文字列の組み立てだけなので、長さは制限しない。AI 側の上限は使う人が判断する |
| `navigator.clipboard` がない、書き込みを拒まれた | 失敗の通知。クリップボードは変わらない |
| Canvas などほかのビューがアクティブ | `getActiveFile()` が Markdown でなければコマンドを出さない |
| 同じノートを2つのペインで開いていて、アクティブでない側を編集した | アクティブなビューの内容を使う（同じファイルなら Obsidian が内容を同期する） |

## 6. テスト

### 6.1 ユニットテスト（ケースの表）

`tests/aiPrompt.test.ts`：

| # | 関数 | 入力 | 期待 |
| --- | --- | --- | --- |
| 1 | `buildAiPrompt` | `T:{{title}}\n{{content}}`、名前 `A`、本文 `本文` | `T:A\n本文` |
| 2 | `buildAiPrompt` | `{{ title }}` `{{content }}`（内側の空白） | 置き換わる |
| 3 | `buildAiPrompt` | `{{title}}` が2か所 | 両方置き換わる |
| 4 | `buildAiPrompt` | 本文に `{{title}}`、`$&` | 本文はそのまま |
| 5 | `buildAiPrompt` | `{{content}}` なしのテンプレート | テンプレートの後に空行1つと本文 |
| 6 | `buildAiPrompt` | `{{content}}` なし、本文が空 | テンプレートだけ |
| 7 | `buildAiPrompt` | テンプレートが `''`・空白と改行だけ | 内蔵の指示文で組み立てた結果と同じ |
| 8 | `buildAiPrompt` | 内蔵の指示文 | 型（`SELF_CHECK_SECTION`・`ANSWER_HEADING`・`- **OK**：`・`- **なぜ**：`）、`3〜5`、`Markdown だけ` を含み、`{{` が残らず、`# {名前}` になる |
| 9 | `buildAiPrompt` | frontmatter 付きの全文 | 結果に frontmatter のキーが入らない |
| 10 | `noteBody` | `---\na: 1\n---\n\n本文\n` | `本文` |
| 11 | `noteBody` | CRLF の frontmatter と本文 | frontmatter を除き、改行は LF |
| 12 | `noteBody` | 閉じていない `---\na: 1\n本文` | 全文（frontmatter として扱わない） |
| 13 | `noteBody` | frontmatter だけ、`''`、空行だけ | `''` |
| 14 | `noteBody` | 本文の途中の `---`（区切り線） | 残す |

`tests/settings.test.ts`：

| # | 入力 | 期待 |
| --- | --- | --- |
| 15 | 保存値に `aiPromptTemplate` がない | `''`、`resetKeys` に入らない |
| 16 | `aiPromptTemplate: '指示 {{content}}'` | そのまま |
| 17 | `aiPromptTemplate: 1` | `''`、`resetKeys` に `aiPromptTemplate` |

`tests/settingDefinitions.test.ts`：「復習ノート」のグループの欄の名前の末尾に `AI 用のプロンプトの指示文` が入る。

### 6.2 手動での確認手順

確認用の Vault（`npm run qa:vault`）で行う。

1. frontmatter のあるノートを開き、コマンド「AI 用のプロンプトをコピー」を実行する。通知が出て、テキストエディタに貼ると、指示文・型・タイトル・本文が入っていて、frontmatter がない
2. 本文を編集した直後（保存を待たずに）実行し、編集した内容が入っている
3. 設定の欄に `{{title}} を要約して` とだけ書いて実行し、末尾に本文が付く。欄を空にすると内蔵の指示文に戻る。ボタン「内蔵の指示文を書き込む」で全文が入る
4. 貼った指示文を ChatGPT か Claude に送り、返ってきた Markdown をノートに貼って、見出しと判定表が崩れずに表示される（AI の出力は毎回違うので、形だけを見る）
5. Canvas をアクティブにすると、コマンドパレットに出ない
6. **iPad**：コマンドパレットから実行し、メモアプリなどに貼れる。ホットキーを割り当てた外付けキーボードからも試す。結果は PR に書く（ここでは確認済みにしない）
7. Android でも 6 と同じ（端末があれば）
8. 設定画面を狭い幅（iPad の分割表示）で開き、テキストエリアが横幅いっぱいで入力できる

## 7. 実装の手順（コミットの単位）

1. `aiPrompt.ts` の純粋関数とテスト（`tests/aiPrompt.test.ts`）
2. 設定 `aiPromptTemplate`（型・既定値・整える処理・設定画面・CSS・設定のテスト）と、コマンド `copy-ai-prompt`
3. README（英語・日本語）

## 8. やらないこと・残るリスク

- AI の API を呼ぶこと、返ってきた Markdown をプラグインがノートに書き込むこと（貼るのは使う人）
- 設定「復習ノートのテンプレート」を型に使うこと（§3）
- 内蔵の型が入ったノート（「復習ノートを作成」で作った直後）の空欄の部分を、本文から除くこと。型ごと AI に渡しても、指示どおりに埋めて返せばよい
- 指示文の英語版は #4 で扱う（`DEFAULT_AI_PROMPT_TEMPLATE` を言語で切り替える）
- リスク：AI が指示に従わず、前置きやコードブロックの囲みを付けて返すことがある。貼るときに使う人が消す。README に書く
- リスク：本文が AI のサービスに送られる。送るかどうかは使う人が決める。README のプライバシーの項と使い方に書く
- リスク：iPad・Android の WebView でクリップボードへの書き込みが拒まれる場合。エディタで開いているノートは読み込みを待たずに書き込むので起きにくいが、実機で確かめるまでは分からない（§6.2 の 6）

## 9. 判断してほしい点

決定（2026-12-30）：すべて A（推奨案）で進める。

1. 本文が空のノートで実行したとき
   - A（推奨）：コピーし、通知に「本文は空です」と添える。教材を AI の画面に直接貼る使い方ができる
   - B：コピーせず、本文が空だと知らせる
2. 設定の既定値
   - A（推奨）：保存値は空の文字列で、空なら内蔵の指示文。内蔵の指示文を直したとき（#4 の言語の切り替えを含む）に、書き換えていない人にも届く
   - B：内蔵の指示文の全文を既定値にする。欄に最初から全文が見えるが、data.json に全文が書かれ、以後の内蔵の指示文の変更が届かない
