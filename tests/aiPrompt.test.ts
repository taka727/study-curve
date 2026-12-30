import { describe, expect, it } from 'vitest';
import { DEFAULT_AI_PROMPT_TEMPLATE, buildAiPrompt, noteBody } from '../src/studyCurve/aiPrompt';
import { ANSWER_HEADING, SELF_CHECK_SECTION } from '../src/studyCurve/noteFile';

// 「AI 用のプロンプトをコピー」の指示文（設計書 #3 §6.1）

describe('buildAiPrompt', () => {
	it('1. {{title}} と {{content}} を置き換える', () => {
		expect(buildAiPrompt('T:{{title}}\n{{content}}', { title: 'A', text: '本文' })).toBe('T:A\n本文');
	});

	it('2. 中括弧の内側の空白を許す', () => {
		expect(buildAiPrompt('{{ title }}/{{content }}', { title: 'A', text: '本文' })).toBe('A/本文');
	});

	it('3. 同じ置き換えが2か所あれば両方', () => {
		expect(buildAiPrompt('{{title}} {{title}} {{content}}', { title: 'A', text: 'x' })).toBe('A A x');
	});

	it('4. 本文の {{title}} や $& はそのまま残す', () => {
		expect(buildAiPrompt('{{content}}', { title: 'A', text: '{{title}} と $& と $1' })).toBe(
			'{{title}} と $& と $1',
		);
	});

	it('5. {{content}} がなければ、空行を1つ挟んで末尾に本文を付ける', () => {
		expect(buildAiPrompt('{{title}} を要約して\n\n', { title: 'A', text: '本文\n' })).toBe(
			'A を要約して\n\n本文\n',
		);
	});

	it('6. {{content}} がなく本文が空なら、テンプレートだけ', () => {
		expect(buildAiPrompt('{{title}} を要約して', { title: 'A', text: '---\na: 1\n---\n' })).toBe(
			'A を要約して',
		);
	});

	it('7. テンプレートが空か空白だけなら、内蔵の指示文を使う', () => {
		const note = { title: 'A', text: '本文' };
		const expected = buildAiPrompt(DEFAULT_AI_PROMPT_TEMPLATE, note);
		expect(buildAiPrompt('', note)).toBe(expected);
		expect(buildAiPrompt(' \n\t\n', note)).toBe(expected);
	});

	it('8. 内蔵の指示文は、問いの数、Markdown だけで返すこと、内蔵の型を含む', () => {
		const prompt = buildAiPrompt('', { title: 'Topic', text: '本文' });
		expect(prompt).toContain('3〜5個');
		expect(prompt).toContain('返すのは Markdown だけにする');
		expect(prompt).toContain(SELF_CHECK_SECTION);
		expect(prompt).toContain(ANSWER_HEADING);
		expect(prompt).toContain('- **OK**：\n- **なぜ**：\n');
		expect(prompt).toContain('# Topic\n');
		expect(prompt).toContain('タイトル：Topic');
		expect(prompt).toContain('内容（ここから）\n本文\n内容（ここまで）');
		expect(prompt).not.toContain('{{');
	});

	it('9. frontmatter は入れない', () => {
		const prompt = buildAiPrompt('', {
			title: 'A',
			text: '---\nstudy-deck: Deck A\ntags: [x]\n---\n本文\n',
		});
		expect(prompt).not.toContain('study-deck');
		expect(prompt).not.toContain('tags: [x]');
		expect(prompt).toContain('本文');
	});
});

describe('noteBody', () => {
	it('10. frontmatter と前後の空行を除く', () => {
		expect(noteBody('---\na: 1\n---\n\n本文\n\n')).toBe('本文');
	});

	it('11. CRLF の frontmatter を除き、改行を LF にそろえる', () => {
		expect(noteBody('---\r\na: 1\r\n---\r\n# T\r\n本文\r\n')).toBe('# T\n本文');
	});

	it('12. 閉じていない frontmatter は本文として扱う', () => {
		expect(noteBody('---\na: 1\n本文')).toBe('---\na: 1\n本文');
	});

	it('13. frontmatter だけ、空、空行だけなら空', () => {
		expect(noteBody('---\na: 1\n---\n')).toBe('');
		expect(noteBody('')).toBe('');
		expect(noteBody('\n \n\t\n')).toBe('');
	});

	it('14. 本文の途中の --- （区切り線）は残す', () => {
		expect(noteBody('---\na: 1\n---\n上\n\n---\n\n下\n')).toBe('上\n\n---\n\n下');
	});
});
