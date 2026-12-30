# #11 タグでデッキを判定できるようにする：詳細設計

- Issue：#11 ／ 優先度：P4 ／ 前提：なし（#14 の取り込みのデッキの判定でも使う）

## 1. 目的と完了条件

デッキにタグを設定できるようにし、フォルダではなくタグでノートを整理している人も、登録時のデッキの自動判定と「未登録のノート」の洗い出しを使えるようにする。

完了条件：

1. デッキの作成・編集のダイアログに「タグ」の欄がある。`subject/math, #科目/数学` のように、カンマか空白で区切って複数入れられ、先頭の `#` はあってもなくてもよい
2. タグが `subject/math` のデッキは、タグ `#subject/math` と、その下の階層のタグ（`#subject/math/algebra`）を持つノートに一致する。大文字と小文字は区別しない。`#subject/maths` には一致しない
3. タグは、ノートの frontmatter の `tags` と本文のタグの両方から読む（Obsidian の `getAllTags`）
4. コマンド「このノートを復習対象に登録」は、フォルダかタグで一致したデッキに登録する。フォルダとタグが別のデッキに一致したときは、タグで一致したデッキを選ぶ（§3）
5. ボードの「未登録のノート」に、フォルダかタグのどちらかで一致する未登録のノートが出る。フォルダがなくタグだけのデッキでも出る
6. 未登録のノートにタグを足したり外したりすると、ボードの「未登録のノート」がすぐに変わる
7. タグを入れていないデッキの動き（フォルダだけの判定、一覧）は今と同じ。`data.json` も、タグを入れなければ今と同じ形のまま
8. 設定の版（`SETTINGS_VERSION`）は 1 のまま（§4.5）

## 2. 現状

- デッキの判定は `src/studyCurve/studyIndex.ts:128` の `resolveDeckForPath`。設定済みのデッキのフォルダのうち、最も深く一致したもの。使うのはコマンドの登録（`src/main.ts:424`）だけ
- 未登録のノートの洗い出しは `src/studyCurve/studyCache.ts:175` の `unregisteredInDeck`（デッキのフォルダの中の未登録のファイル）と、それをフォルダごとにまとめる `groupUnregisteredByDir`（`:189`）。フォルダが空のデッキは対象にしない（`src/studyCurve/StudyBoardView.ts:488`）
- 入れ子のフォルダのデッキ（`A` と `A/B`）では、`A/B` の未登録のノートは両方のデッキの一覧に出る（一覧は排他ではない）
- インデックス（`StudyIndex`）は、未登録のファイルを `TFile` のまま持つ。frontmatter の変更の通知で、未登録のままのファイルは同じ `TFile` なら「変わっていない」とし、描き直さない（`src/studyCurve/studyCache.ts:119`）。タグを見るには、ここを変える必要がある
- デッキの設定は `DeckConfig`（`name`・`folder`・`examDate`）。読み込みの `normalizeDecks`（`src/settings.ts:213`）は知らないキーを残す（`...raw`）。名前の変更などの保存（`src/studyCurve/actions.ts:706`）も `{ ...target, ...copyDeck(next) }` で知らないキーを残す

## 3. 方針

- `DeckConfig` に省略できる項目 `tags?: string[]` を足す。省略できる形にするのは、タグを使わない人の `data.json` に `tags: []` を書き足さない（同期に差分を出さない）ためと、`DeckConfig` を組み立てている今のコードとテストを変えずに済ませるため
- タグは整えて保存する：先頭の `#` を取り、前後の空白を取り、小文字にする。比べるときも小文字で比べる（Obsidian のタグは大文字と小文字を区別しない）
- ノートのタグは `getAllTags(metadataCache.getFileCache(file))`（0.9.20）で読む。frontmatter の `tags` と本文のタグの両方を返す（コードブロックの中は Obsidian が除く）
- 判定の優先順位（推奨）：**タグで一致したデッキを、フォルダで一致したデッキより先にする**
  - タグはノートに1件ずつ付ける印で、フォルダは場所（まとめて決まる）。両方に一致したら、ノートに付けた印のほうが意図をよく表す
  - 例：フォルダ `Notes/Deck A` のデッキ「Deck A」と、タグ `subject/math` のデッキ「Math」。`Notes/Deck A/x.md` に `#subject/math` があれば Math
  - タグ同士で複数のデッキに一致したら、階層の深いタグ（`/` の数が多い）のデッキ。同じ深さなら設定の順で先のデッキ
  - フォルダ同士は今のまま（最も深く一致したデッキ）
- 未登録の一覧は、今と同じく排他にしない：フォルダかタグのどちらかで一致すれば、そのデッキの一覧に出る。今のフォルダだけの人の一覧が変わらないため。優先順位は、1件の登録で自動で選ぶデッキ（と #14 の取り込み）だけに使う
- インデックスに、未登録のファイルのタグを持たせる（`unenrolledTags`）。タグの変化を検知して描き直すため。登録済みのノートのタグは持たない（デッキは frontmatter にあるので要らない）

採らなかった方法：

- frontmatter の `tags` だけを読む：本文にタグを書く人が多い。`getAllTags` で両方を読む（§9 の 2）
- フォルダを先にする：§3 の理由。§9 の 1 に選択肢として残す
- 両方に一致したら毎回デッキを選んでもらう：コマンドの登録が1手増える。一致したデッキが1つでないときだけ選ぶ形も、優先順位があれば要らない

## 4. 詳細

### 4.1 変更するファイル

| ファイル | 変更 |
| --- | --- |
| `src/studyCurve/types.ts` | `DeckConfig.tags?: string[]` |
| `src/studyCurve/deckTags.ts` | 新規。タグの整え方、入力の読み方、一致の判定、デッキの判定 |
| `src/studyCurve/studyIndex.ts` | `resolveDeckForPath` を `resolveDeck`（パスとタグ）に置き換える |
| `src/studyCurve/studyCache.ts` | `StudyIndex.unenrolledTags`、`StudyIndexStore` のタグの読み込みと変化の検知、`unregisteredInDeck` |
| `src/main.ts` | インデックスにタグを読む関数を渡す、コマンドの登録で `resolveDeck` |
| `src/settings.ts` | `normalizeDecks` で `tags` を整える、デッキの行の説明にタグ |
| `src/studyCurve/deckInference.ts` | `DeckInput.tags`、`validateDeckInput`、`deckListWarnings`（同じタグのデッキ） |
| `src/studyCurve/DeckEditModal.ts` | 「タグ」の欄 |
| `src/studyCurve/actions.ts` | `copyDeck` に `tags` |
| `src/studyCurve/StudyBoardView.ts` | 未登録の欄の対象をフォルダかタグのあるデッキに、案内の文言 |
| `tests/deckTags.test.ts`（新規）、`tests/studyCache.test.ts`、`tests/deckInference.test.ts`、`tests/settings.test.ts`、`tests/studyIndex.test.ts` | §6.1 |
| `README.md`・`README.ja.md` | デッキの説明、設定の表 |

### 4.2 型と関数（TypeScript のシグネチャ）

```ts
// src/studyCurve/types.ts
export interface DeckConfig {
	name: string;
	folder: string;
	examDate: string | null;
	/** 判定に使うタグ（# なし、小文字）。省略は [] と同じ（#11） */
	tags?: string[];
}
```

```ts
// src/studyCurve/deckTags.ts

/**
 * タグを整える：前後の空白と先頭の # を取り、小文字にし、末尾の / を取る。
 * タグとして使えなければ null（空、空白・カンマを含む、数字と / だけ、// を含む）
 */
export function normalizeTag(raw: string): string | null;

/** 入力欄の文字列を読む。カンマ・読点・空白で区切る。重複は1つにまとめる（最初の順を保つ） */
export function parseTagsInput(raw: string): { tags: string[]; invalid: string[] };

/** 入力欄に出す形（`subject/math, 科目/数学`） */
export function formatTags(tags: readonly string[]): string;

/** デッキのタグ（tags がなければ []） */
export function deckTags(deck: DeckConfig): string[];

/** ノートのタグ（getAllTags の値。# 付き、大文字を含む）が、デッキのタグかその下の階層に一致するか */
export function tagMatches(noteTag: string, deckTag: string): boolean;

/** getAllTags の値を、比べる形（# なし、小文字、重複なし）にする */
export function noteTagsForMatch(tags: readonly string[] | null): string[];

export interface DeckMatch {
	deck: DeckConfig;
	by: 'tag' | 'folder';
}

/**
 * ノートのデッキを決める（§3 の優先順位）。タグで一致したデッキ（深いタグ → 設定の順）、
 * なければフォルダで最も深く一致したデッキ、なければ null
 * @param noteTags noteTagsForMatch で整えたタグ
 */
export function resolveDeck(path: string, noteTags: readonly string[], decks: readonly DeckConfig[]): DeckMatch | null;

/** そのデッキの一覧に出すか（フォルダかタグのどちらかで一致。排他ではない） */
export function matchesDeck(path: string, noteTags: readonly string[], deck: DeckConfig): boolean;
```

```ts
// src/studyCurve/studyCache.ts
export interface StudyIndex {
	notes: StudyNote[];
	unenrolled: TFile[];
	/** 未登録のファイルのタグ（noteTagsForMatch の形）。タグのないファイルは入れない（#11） */
	unenrolledTags: ReadonlyMap<string, readonly string[]>;
}

export class StudyIndexStore {
	constructor(
		listFiles: () => TFile[],
		read: (file: TFile) => StudyNote | null,
		/** ファイルのタグ（noteTagsForMatch の形）。未登録のファイルにだけ呼ぶ */
		readTags: (file: TFile) => string[],
	);
	// get・invalidate・update・rename・remove は今と同じ引数
}

/** デッキの一覧に出す未登録のファイル（matchesDeck）。フォルダもタグもないデッキは [] */
export function unregisteredInDeck(index: StudyIndex, deck: DeckConfig): TFile[];
```

```ts
// src/studyCurve/deckInference.ts
export interface DeckInput {
	name: string;
	folder: string;
	examDate: string;
	/** 入力欄の文字列 */
	tags: string;
}
// DeckInputError.field に 'tags' を足す
```

### 4.3 処理の流れ

インデックス：

1. `main.ts` は `StudyIndexStore` に `readTags: (file) => noteTagsForMatch(getAllTags(this.app.metadataCache.getFileCache(file) ?? {}))` を渡す
2. 全体から作るとき：未登録のファイルについて `readTags` を呼び、空でなければ `unenrolledTags` に入れる
3. `update(file)`：未登録のまま（`note === null && fileAt !== -1`）のとき、`readTags(file)` と今の値を比べる（順に並べた文字列で）。同じ `TFile` でタグも同じなら false（描き直さない）。違えば `unenrolledTags` を差し替えた新しいインデックスにして true。登録した・外したときは、`unenrolledTags` から消す・入れる
4. `rename`：古いパスの項目を消し、新しいパスで読み直す。`remove`：消す
5. 描き直しはインデックスが変わったときだけ（今と同じ）。タグのない Vault では `unenrolledTags` は空で、比べるのは空の配列同士

登録のコマンド（`enrollWithDeckPrompt`）：

1. `resolveDeck(file.path, noteTagsForMatch(getAllTags(cache)), settings.decks)`（インデックスではなく、その場で読む。登録済みかどうかに関わらず使えるように）
2. 一致すれば、そのデッキに登録（今と同じ通知）。なければ今と同じくデッキを選ぶ

ボードの未登録の欄：

1. 対象のデッキ：`deck.folder !== '' || deckTags(deck).length > 0`（今は `deck.folder !== ''`）
2. `groupUnregisteredByDir`：今のまま（フォルダの中のファイルはデッキのフォルダからの相対、外のファイルは Vault のパスで、親のフォルダごとにまとめる）。タグだけのデッキでは、Vault の中の親のフォルダの名前で並ぶ
3. 「すべて登録」「登録」の確認は今のまま（デッキの名前とフォルダで文言を作る。フォルダの外のファイルは Vault のパスで出る。`displayPath` の今の扱い）

デッキの作成・編集のダイアログ：

1. 「フォルダ」の下に「タグ」の欄（テキスト）。初期値は `formatTags(deckTags(initial))`
2. 確定のときに `validateDeckInput` が `parseTagsInput` で読み、`invalid` があれば `{ field: 'tags', message: TEXT.tagsInvalid(invalid.join(', ')) }`
3. タグが空なら `DeckConfig` に `tags` を入れない（キーごと省く）。編集で全部消したときも、キーを消す（`{ ...target, ...copyDeck(next) }` で前の `tags` が残らないように、`copyDeck` は `tags` がないとき `tags: undefined` を返さず、`updateDeck` の側で `delete copy.tags` する）

### 4.4 UI（文言、表示の条件、CSS、狭い幅とタッチ操作）

| キー | 文言 |
| --- | --- |
| `tags`（ダイアログの欄） | `タグ` |
| `tagsDesc` | `このタグ（とその下の階層のタグ）を持つノートを「未登録のノート」に出し、登録時のデッキの自動判定に使います。カンマか空白で区切って複数入れられます。# は付けても付けなくてもかまいません。フォルダとタグの両方が別のデッキに一致したときは、タグのデッキを選びます。` |
| `tagsPlaceholder` | `例：subject/math, 科目/数学` |
| `tagsInvalid(list)` | `タグとして使えない値があります：{list}` |
| `deckSummary`（設定のデッキの行。変える） | `フォルダ：{folder} ／ タグ：{tags} ／ 試験日：{examDate} ／ ノート {count} 件`。タグがなければ `タグ：なし` |
| `tagShared(tag, other)`（設定のデッキの行の警告） | `タグ #{tag} は「{other}」にもあります。両方に一致するノートは、上にあるデッキに登録されます。` |
| `noDeckFolder`（ボード。変える） | `デッキにフォルダかタグを設定すると、そこに当てはまる未登録ノートがここに出ます。` |
| `deckIntro`（設定。変える） | `フォルダとタグは未登録ノートの洗い出しと、ノート登録時のデッキ自動判定に使う。試験日を入れると、それを越える復習予定は試験日当日まで前倒しされる。` |

- 設定のデッキの行に出すタグは `#` を付ける（`#subject/math, #科目/数学`）
- CSS は足さない（ダイアログの欄は今の `Setting` の行）

### 4.5 設定とデータの互換性

- **移行は要らない**。`settingsMigration.ts` の先頭の規則（「項目を足すだけなら要らない」）どおり、`DeckConfig` に省略できる項目を足すだけで、ほかの項目の意味と形は変えない。`SETTINGS_VERSION` は 1 のまま
  - 確かめたこと：版 1 の `normalizeDecks` は各デッキの知らないキーを残す（`...raw`）。名前の変更・編集の保存は `{ ...target, ...copyDeck(next) }` で知らないキーを残す。新しいデッキの追加（`addDecks`）はタグなしで入れる。したがって、この版で入れたタグは、古い版に戻して設定を保存しても消えない（古い版はタグを使わないだけ）
- `normalizeDecks` に `tags` の整える処理を足す：
  - ない → そのまま（キーを足さない）
  - 配列で、要素がすべて文字列 → 各要素を `normalizeTag` し、null を除き、重複をまとめる。空になったらキーを消す。除いた要素があれば `resetKeys` に `decks[i].tags`
  - 配列でない、文字列でない要素がある → キーを消し、`resetKeys` に `decks[i].tags`
- frontmatter には何も書かない。ノートのタグも書き換えない

## 5. エッジケースとエラー処理

| 場面 | 扱い |
| --- | --- |
| タグの大文字と小文字（`#SUBJECT/MATH` と `subject/math`） | 一致する |
| 下の階層のタグ（`#subject/math/algebra`） | `subject/math` に一致する。`subject/math/algebra` のデッキもあれば、そちらが深いので選ばれる |
| 上の階層のタグ（ノートは `#subject`、デッキは `subject/math`） | 一致しない |
| frontmatter の `tags: [subject/math]`（# なし）、`tag:`、`tags: subject/math, x`（文字列） | `getAllTags` が読む形なら一致する（Obsidian の読み方に従う） |
| 本文のコードブロックの中の `#subject/math` | Obsidian がタグとして読まないので一致しない |
| 日本語のタグ（`#科目/数学`） | 使える。小文字にしても変わらない |
| 数字だけのタグ（`#2026`）、空白を含む入力 | 使えない値として入力でエラー |
| 同じタグを2つのデッキに入れた | 設定の行で警告。判定は設定の順で先のデッキ。未登録の一覧は両方に出る |
| フォルダが `A`、タグが `x` のデッキと、フォルダが `A/B` のデッキ。`A/B/n.md` に `#x` | タグが先なので `A` のデッキ（§9 の 1） |
| 未登録のノートが多く、タグも多い（数千件） | インデックスを作るときに1回だけ `getAllTags` を呼ぶ。変化は1件ずつ |
| 未登録のノートの本文だけを変えた（タグは同じ） | 描き直さない（タグを比べるので、今と同じ） |
| 登録済みのノートのタグを変えた | 何もしない（デッキは `study-deck` で決まっている。タグを変えても所属は変わらない） |
| タグを外したデッキ（編集で空にした） | キーを消す。一覧と判定はフォルダだけに戻る |
| 手で `tags: "subject"`（文字列）と書いた | 整える処理で消し、`resetKeys` に入れる（開発者コンソールに出る） |

## 6. テスト

### 6.1 ユニットテスト（ケースの表）

`tests/deckTags.test.ts`：

| # | 関数 | 入力 | 期待 |
| --- | --- | --- | --- |
| 1 | `normalizeTag` | `#SUBJECT/MATH`、` subject/math/ `、`科目/数学` | `subject/math`、`subject/math`、`科目/数学` |
| 2 | `normalizeTag` | `''`、`#`、`a b`、`2026`、`1/2`、`a//b` | null |
| 3 | `parseTagsInput` | `subject/math, #x　y、z` | tags `['subject/math','x','y','z']` |
| 4 | `parseTagsInput` | `a, A, #a` | `['a']` |
| 5 | `parseTagsInput` | `a, 2026` | tags `['a']`、invalid `['2026']` |
| 6 | `tagMatches` | `#subject/math` と `subject/math`、`#SUBJECT/MATH/algebra` と `subject/math` | true、true |
| 7 | `tagMatches` | `#subject/maths` と `subject/math`、`#subject` と `subject/math` | false、false |
| 8 | `noteTagsForMatch` | `['#A', '#a', '#b/c']`、null | `['a','b/c']`、`[]` |
| 9 | `resolveDeck` | フォルダのデッキ A（`F`）とタグのデッキ B（`t`）、`F/n.md` に `t` | B（`by: 'tag'`） |
| 10 | `resolveDeck` | タグ `t` の B と `t/u` の C、ノートに `t/u` | C |
| 11 | `resolveDeck` | 同じタグ `t` の B と C（B が先） | B |
| 12 | `resolveDeck` | タグに一致なし、フォルダ `F` と `F/G`、`F/G/n.md` | `F/G` のデッキ（今と同じ） |
| 13 | `resolveDeck` | どちらにも一致なし | null |
| 14 | `matchesDeck` | タグだけのデッキ（フォルダ `''`） | タグで一致すれば true、フォルダは見ない |

`tests/studyCache.test.ts`：

| # | 入力 | 期待 |
| --- | --- | --- |
| 15 | 全体から作る | 未登録でタグのあるファイルだけ `unenrolledTags` に入る |
| 16 | 未登録のファイルのタグを足した `update` | true、`unenrolledTags` が新しい値 |
| 17 | タグは同じで本文だけ変わった `update` | false |
| 18 | 未登録のファイルを登録した `update` | `unenrolledTags` から消える |
| 19 | `rename`・`remove` | 古いパスが消え、新しいパスで入る |
| 20 | `unregisteredInDeck`：タグだけのデッキ | タグで一致する未登録のファイル（フォルダの外も） |
| 21 | `unregisteredInDeck`：フォルダだけのデッキ | 今と同じ |

`tests/deckInference.test.ts`：`validateDeckInput` のタグ（正しい入力、使えない値のエラー、空ならキーなし）、`deckListWarnings` の同じタグ。`tests/settings.test.ts`：`normalizeDecks` のタグ（ない、正しい、整える、壊れた値）と、タグのない保存値で `decks` が今と同じ形（`tags` のキーが増えない）。

### 6.2 手動での確認手順

1. デッキ「Math」をフォルダなし・タグ `subject/math` で作る。`#subject/math` を本文に書いた未登録のノートと、frontmatter の `tags` に `subject/math/algebra` を書いたノートが、ボードの「未登録のノート」の Math に出る
2. 未登録のノートに `#subject/math` を書き足すと、保存の直後にボードに出る。消すと消える
3. フォルダ `Notes/Deck A` のデッキ「Deck A」も作り、`Notes/Deck A/x.md` に `#subject/math` を書いて、コマンド「このノートを復習対象に登録」で Math に登録される。タグを消したノートは Deck A に登録される
4. 同じタグを2つのデッキに入れると、設定のデッキの行に警告が出る
5. タグを入れていない Vault で、`data.json` の `decks` に `tags` のキーが増えていない
6. 設定のデッキの行に `タグ：#subject/math` が出る
7. 日本語のタグ、大文字のタグで同じことを確かめる

## 7. 実装の手順（コミットの単位）

1. `deckTags.ts`（整え方・入力・一致・判定）とテスト。`DeckConfig.tags`
2. 設定の読み込み（`normalizeDecks`）と `copyDeck`・`updateDeck` のキーの扱い、テスト
3. インデックスのタグ（`StudyIndexStore`、`unregisteredInDeck`）とテスト、`main.ts` の `readTags`
4. コマンドの登録の判定を `resolveDeck` に、ボードの未登録の欄
5. デッキのダイアログと設定の行（入力、検証、警告）
6. README

## 8. やらないこと・残るリスク

- 未登録の一覧を排他にすること（1件のノートを1つのデッキの一覧にだけ出す。§9 の 3）
- 登録済みのノートのタグが変わったときに、デッキを付け替えること
- タグからデッキを推定して作ること（今のフォルダの推定 `inferDecksFromNotes` のタグ版）
- タグの候補を入力欄に出すこと（`metadataCache` の非公開の `getTags` を使わないと全部のタグを取れない）
- リスク：本文のタグも読むので、本文にたまたま書いたタグ（`#subject/math について` のメモ）でも一致する。frontmatter だけにしたい人向けの切り替えは作らない（§9 の 2）
- リスク：`getAllTags` が返すタグの形（frontmatter のタグに `#` を付けるか）は Obsidian の版で変わったことがある。`noteTagsForMatch` で `#` の有無によらず扱う

## 9. 判断してほしい点

決定（2026-12-30）：すべて A（推奨案）で進める。

1. フォルダとタグが別のデッキに一致したときの優先順位
   - A（推奨）：タグを先にする（§3）
   - B：フォルダを先にする。フォルダで整理していて、補助にタグを使う人に向く
   - C：一致したデッキが2つ以上なら、毎回デッキを選んでもらう（コマンドの登録が1手増える）
2. ノートのタグの読み元
   - A（推奨）：frontmatter と本文の両方（`getAllTags`）。Obsidian のタグの一覧と同じ
   - B：frontmatter の `tags` だけ。意図せず一致することが減るが、本文にタグを書く人は使えない
3. 未登録の一覧
   - A（推奨）：今と同じく排他にしない（フォルダかタグのどちらかで一致すれば、そのデッキに出る）。フォルダだけの人の一覧が変わらない
   - B：`resolveDeck` で選ばれるデッキにだけ出す。一覧から登録したデッキと、コマンドで登録したときのデッキが必ず同じになるが、入れ子のフォルダの人は親のデッキの一覧から子のフォルダのノートが消える
