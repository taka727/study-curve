// 「AI 用のプロンプトをコピー」（#3）の指示文を組み立てる。
// Obsidian に依存しない純粋な関数だけを置き、ユニットテストで固める。
import { frontmatterLength, splitLines } from './checkboxes';
import { DEFAULT_NOTE_TEMPLATE } from './noteFile';

/**
 * 内蔵の指示文。{{title}} と {{content}} は buildAiPrompt で置き換える。
 * 型は「復習ノートを作成」の内蔵の型と同じものを埋め込む（型を二重に持たないため）。
 * 型も本文も Markdown なので、コードブロックで囲まずに「（ここから）」「（ここまで）」の行で区切る
 * （本文に ``` があっても囲みが崩れない）
 */
export const DEFAULT_AI_PROMPT_TEMPLATE = `この内容から、読む前に答える問いを3〜5個と、覚えるべきOK行を作って。次のMarkdownの型で返して。

- 問いは「✅ 思い出せるか」の「例1」「例2」…の位置に、太字の見出しに続けて書く。問いの数に合わせて例を増やす
- 問いには答えを書かない。定義をそのまま聞くのではなく、場面から答えを選ぶ問いにする
- 「🎯 答え合わせ」の OK 行は1〜2行。言えたかどうかを判定する語を太字にする
- 「なぜ」は1行
- 判定表と見出しは型のまま変えない
- frontmatter（--- で囲んだ部分）は書かない
- 返すのは Markdown だけにする。前置き、説明、コードブロックの囲み（\`\`\`）は付けない

型（ここから）
${DEFAULT_NOTE_TEMPLATE}型（ここまで）

タイトル：{{title}}

内容（ここから）
{{content}}
内容（ここまで）
`;

export interface AiPromptNote {
	/** ノートの名前（TFile.basename） */
	title: string;
	/** ノートの全文（frontmatter を含む） */
	text: string;
}

const PLACEHOLDER = /\{\{\s*(title|content)\s*\}\}/g;
const CONTENT_PLACEHOLDER = /\{\{\s*content\s*\}\}/;

/**
 * ノートの全文から frontmatter を除いた本文。前後の空行を除き、改行は LF にそろえる
 * （指示文は LF なので、CRLF のノートでも混ざらないように）。
 * 閉じていない frontmatter（--- が1つだけ）は本文として扱う（frontmatterLength と同じ判定）
 */
export function noteBody(text: string): string {
	const lines = splitLines(text);
	return lines
		.slice(frontmatterLength(lines))
		.map((line) => line.text)
		.join('\n')
		.replace(/^(?:[ \t]*\n)+/, '')
		.trimEnd();
}

/**
 * 指示文のテンプレートに、ノートの名前と本文を埋めた文字列を返す。
 * template が空（空白だけを含む）なら DEFAULT_AI_PROMPT_TEMPLATE を使う。
 * {{title}}・{{content}}（中括弧の内側の空白は許す）を1回の走査で置き換えるので、
 * 本文に {{title}} と書かれていても、もう一度展開しない。
 * テンプレートに {{content}} がなく、本文が空でなければ、空行を1つ挟んで末尾に本文を付ける
 */
export function buildAiPrompt(template: string, note: AiPromptNote): string {
	const source = template.trim() === '' ? DEFAULT_AI_PROMPT_TEMPLATE : template;
	const body = noteBody(note.text);
	const vars = { title: note.title, content: body };
	const rendered = source.replace(PLACEHOLDER, (_match, key: keyof typeof vars) => vars[key]);
	if (CONTENT_PLACEHOLDER.test(source) || body === '') return rendered;
	return `${rendered.trimEnd()}\n\n${body}\n`;
}
