import { App, Notice, PluginSettingTab, Setting, TFolder, requireApiVersion } from 'obsidian';
import type { SettingDefinition, SettingDefinitionItem, TextAreaComponent } from 'obsidian';
import type StudyCurvePlugin from './main';
import { SETTINGS_VERSION, SettingsData, migrateSettingsData } from './settingsMigration';
import { findNoteTemplate } from './studyCurve/actions';
import { DEFAULT_AI_PROMPT_TEMPLATE } from './studyCurve/aiPrompt';
import { isCalendarDate, todayISO } from './studyCurve/dateUtils';
import { ConfirmModal } from './studyCurve/ConfirmModal';
import {
	buildDeckRemoveConfirm,
	planDeckRename,
	renameHint,
	renameSubmitLabel,
} from './studyCurve/deckChange';
import { deckListWarnings, normalizeFolderInput } from './studyCurve/deckInference';
import { DeckEditModal } from './studyCurve/DeckEditModal';
import { FileSuggest } from './studyCurve/FileSuggest';
import { DEFAULT_INTERVALS, formatIntervals, parseIntervals } from './studyCurve/schedule';
import { ParseResult, parseIntegerInput, parseIntervalsInput } from './studyCurve/settingsInput';
import { daysToExam } from './studyCurve/reviewQueue';
import type { QueueOptions } from './studyCurve/reviewQueue';
import { countNotesByDeck } from './studyCurve/studyIndex';
import { DeckConfig } from './studyCurve/types';

// 新しく足す・変えた UI の文言（#15 の多言語化で移しやすいように先頭にまとめる）
const TEXT = {
	noteHeading: '復習ノート',
	clearChecksName: '採点したら本文のチェックを外す',
	clearChecksDesc:
		'☆◯△✗ で採点したとき、下の「チェックを外す見出し」を含む見出しの下にある完了のチェック（- [x]）を未完了（- [ ]）に戻す。「思い出せるか」の自己チェックを毎回やり直すため。ほかの見出しの下、frontmatter、コードブロックの中は変更しない。',
	checkSectionName: 'チェックを外す見出し',
	checkSectionDesc:
		'この文字列を含む見出しから、同じかそれより上のレベルの次の見出しの手前までが対象。大文字と小文字は区別しない。空にすると何も外さない。',
	noDecks:
		'まだデッキがありません。「デッキを追加」から作るか、復習ボードの案内から、登録済みのノートのデッキを取り込めます。',
	deckCreated: (name: string) => `デッキ「${name}」を作成しました`,
	templateName: '復習ノートのテンプレート',
	templateDesc:
		'「復習ノートを作成」で使うテンプレートのファイル。空欄なら内蔵の型を使います。{{title}}・{{deck}}・{{date}} が置き換わります。',
	templatePlaceholder: '例：Templates/復習ノート.md',
	templateMissing: 'ファイルが見つかりません。内蔵の型が使われます。',
	// 「AI 用のプロンプトをコピー」の指示文（#3）
	aiPromptName: 'AI 用のプロンプトの指示文',
	aiPromptDesc:
		'「AI 用のプロンプトをコピー」で使う指示文。空欄なら内蔵の指示文を使います。{{title}} はノートの名前、{{content}} は本文（frontmatter を除く）に置き換わります。{{content}} がなければ、本文は末尾に付きます。',
	aiPromptFill: '内蔵の指示文を書き込む',
	aiPromptOverwriteTitle: '指示文を上書きしますか',
	aiPromptOverwriteMessage:
		'今の指示文を、内蔵の指示文で置き換えます。今の指示文は戻せません。',
	aiPromptOverwriteConfirm: '上書きする',
	aiPromptChanged:
		'確認のあいだに指示文が同期で変わったため、上書きしませんでした。新しい指示文を確かめてから、もう一度押してください',
	// 数値と間隔の欄（#26）
	intervalsDesc: (defaults: string) =>
		`カンマ区切り。左からステージ0,1,2…の間隔。◯でステージが1つ進み、△は据え置き、✗でステージ0に戻る。☆（初見）は据え置きで、この間隔ではなく3日固定。最終ステージ以降は末尾の間隔を繰り返す。空欄なら既定の間隔（${defaults}）を使う。`,
	invalidKeep: (error: string, saved: string) => `${error}（保存されている値：${saved}）`,
	blankValue: '空欄',
	// デッキの一覧（#26）
	unnamed: '（名前なし）',
	deckSummary: (folder: string, examDate: string, count: number) =>
		`フォルダ：${folder} ／ 試験日：${examDate} ／ ノート ${count} 件`,
	noFolder: 'なし',
	noExamDate: '未設定',
	daysLeft: (days: number) => `（あと ${days} 日）`,
	examToday: '（今日）',
	examOver: '（終了）',
	edit: '編集',
	statusBarName: 'ステータスバーに今日の復習件数を出す',
	statusBarDesc: 'デスクトップのみ。クリックで復習ボードを開く。件数は復習ボードの今日の一覧と同じ（1日に出す上限まで）。',
	deckMissing: 'デッキが見つかりませんでした。設定画面を開き直してください。',
	// 見出しと、デッキの欄の説明（#1 で、新旧の描き方で同じ文言を使うために移した）
	intervalsHeading: '復習間隔',
	deckHeading: 'デッキ（資格・科目）',
	deckIntro:
		'フォルダは未登録ノートの洗い出しと、ノート登録時のデッキ自動判定に使う。試験日を入れると、それを越える復習予定は試験日当日まで前倒しされる。',
	addDeck: 'デッキを追加',
	removeDeck: 'このデッキを削除',
};

/**
 * 設定画面の1行（#1）。build は渡された行に名前・説明・入力欄を付ける。
 * Obsidian 1.13 以上の宣言的な描き方（getSettingDefinitions）と、それより古い版の display で同じものを使う
 */
interface SettingRow {
	name: string;
	/** 設定の検索に使う説明（描くときは build が付け直す） */
	desc?: string;
	build: (setting: Setting) => void;
}

interface SettingSection {
	heading: string;
	rows: SettingRow[];
}

/** 一覧の試験日。年が分かるように YYYY-MM-DD で出し、残りの日数を添える（formatShort は年がない） */
function examDateLabel(examDate: string | null, today: string): string {
	if (examDate === null) return TEXT.noExamDate;
	const days = daysToExam(examDate, today) ?? 0;
	const rest = days > 0 ? TEXT.daysLeft(days) : days === 0 ? TEXT.examToday : TEXT.examOver;
	return `${examDate}${rest}`;
}

export interface StudyCurveSettings {
	/** 設定の形の版（#27）。保存のたびに書く。画面では使わない */
	version: number;
	decks: DeckConfig[];
	intervalsRaw: string;
	finalSprintDays: number;
	dailyLimit: number;
	forecastDays: number;
	// 採点した直後にキューの次のノートを開くか
	autoAdvance: boolean;
	// 採点時に、checkSectionHeading を含む見出しの下のチェックを外すか。
	// ほかの人のノートのタスクを書き換えないように、既定は OFF（#20）
	clearChecksOnGrade: boolean;
	// チェックを外すセクションの見出しに含まれる文字列。空なら何も外さない
	checkSectionHeading: string;
	// 「復習ノートを作成」で使うテンプレートのファイルのパス。空なら内蔵の型（#10）
	noteTemplatePath: string;
	// ステータスバーに今日の復習の件数を出すか（デスクトップのみ。モバイルにはステータスバーがない）
	showStatusBar: boolean;
	// 「AI 用のプロンプトをコピー」の指示文。空なら内蔵の指示文（#3）。
	// 既定値を内蔵の指示文の全文にしないのは、保存したときに全文が data.json に残り、
	// あとで内蔵の指示文を直しても、書き換えていない人に届かなくなるため
	aiPromptTemplate: string;
}

// デッキの既定は空。最初のデッキは復習ボードの案内から作るか、登録済みのノートから取り込む。
// この定数は直接使わず、loadSettingsData で複製してから使う（デッキの追加が定数を書き換えないように）。
export const DEFAULT_SETTINGS: StudyCurveSettings = {
	version: SETTINGS_VERSION,
	decks: [],
	intervalsRaw: formatIntervals(DEFAULT_INTERVALS),
	finalSprintDays: 7,
	dailyLimit: 20,
	forecastDays: 14,
	autoAdvance: true,
	clearChecksOnGrade: false,
	checkSectionHeading: '思い出せるか',
	noteTemplatePath: '',
	showStatusBar: true,
	aiPromptTemplate: '',
};

/** 整数の設定と、その下限。整える処理（#27）と設定画面の入力の検証（#26）で同じ値を使う */
export const INTEGER_SETTINGS = {
	dailyLimit: { min: 0 }, // 0 は無制限
	finalSprintDays: { min: 0 }, // 0 は直前総ざらいなし
	forecastDays: { min: 1 },
} as const satisfies Record<string, { min: number }>;

export interface LoadedSettings {
	settings: StudyCurveSettings;
	/** 保存されていた版。保存がなければ null、版の番号がなければ 0 */
	savedVersion: number | null;
	/** このプラグインより新しい版で保存されていた（保存を止める） */
	newer: boolean;
	/** 保存値が設定として読めなかった（既定値で動く） */
	invalid: boolean;
	/** 整える処理で既定値に戻した項目の名前（開発者コンソールに出す。通知はしない） */
	resetKeys: string[];
}

/** 複製は JSON の往復で行う（structuredClone は iOS の Safari 15.4 以降の機能のため）。設定はもともと JSON */
function cloneJson<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isString = (value: unknown): value is string => typeof value === 'string';
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';

/**
 * 移行した保存値の型を確かめ、合わない項目だけ既定値にする（#27）。知らないキーは残す。
 * 書かれていない項目は既定値で補うだけで、既定値に戻した項目には数えない（項目を足す前の保存値）。
 * 戻り値は DEFAULT_SETTINGS とも引数とも、配列やオブジェクトを共有しない
 */
export function normalizeSettings(data: SettingsData): {
	settings: StudyCurveSettings;
	resetKeys: string[];
} {
	const defaults = cloneJson(DEFAULT_SETTINGS);
	const source = cloneJson(data);
	const resetKeys: string[] = [];
	const take = <T>(key: string, isValid: (value: unknown) => value is T, fallback: T): T => {
		const value = source[key];
		if (isValid(value)) return value;
		if (value !== undefined) resetKeys.push(key);
		return fallback;
	};
	const integer = (key: keyof typeof INTEGER_SETTINGS): number =>
		take(
			key,
			// 文字列の "5" も既定値にする（手で書いた値を推測で読まない）
			(value): value is number =>
				typeof value === 'number' &&
				Number.isInteger(value) &&
				value >= INTEGER_SETTINGS[key].min,
			defaults[key],
		);

	const decks = normalizeDecks(source['decks'], resetKeys);
	return {
		settings: {
			...source,
			version: SETTINGS_VERSION,
			decks,
			intervalsRaw: take('intervalsRaw', isString, defaults.intervalsRaw),
			finalSprintDays: integer('finalSprintDays'),
			dailyLimit: integer('dailyLimit'),
			forecastDays: integer('forecastDays'),
			autoAdvance: take('autoAdvance', isBoolean, defaults.autoAdvance),
			clearChecksOnGrade: take('clearChecksOnGrade', isBoolean, defaults.clearChecksOnGrade),
			checkSectionHeading: take('checkSectionHeading', isString, defaults.checkSectionHeading),
			noteTemplatePath: take('noteTemplatePath', isString, defaults.noteTemplatePath),
			showStatusBar: take('showStatusBar', isBoolean, defaults.showStatusBar),
			aiPromptTemplate: take('aiPromptTemplate', isString, defaults.aiPromptTemplate),
		},
		resetKeys,
	};
}

/**
 * デッキの一覧を整える。名前（文字列）のない要素は、どのノートともつながらないので捨てる。
 * 同じ名前や空の名前のデッキは消さない（どれを残すかは利用者が決める。#26 の設定画面で警告する）
 */
function normalizeDecks(value: unknown, resetKeys: string[]): DeckConfig[] {
	if (value === undefined) return [];
	if (!Array.isArray(value)) {
		resetKeys.push('decks');
		return [];
	}
	const decks: DeckConfig[] = [];
	value.forEach((raw: unknown, index) => {
		const at = `decks[${index}]`;
		if (!isRecord(raw) || typeof raw['name'] !== 'string') {
			resetKeys.push(at);
			return;
		}
		const folder = raw['folder'];
		if (folder !== undefined && typeof folder !== 'string') resetKeys.push(`${at}.folder`);
		const examDate = raw['examDate'];
		// 存在しない日付（2026-02-30）は計算がずれるので未設定にする
		const validExamDate = isCalendarDate(examDate);
		if (!validExamDate && examDate !== null && examDate !== undefined) {
			resetKeys.push(`${at}.examDate`);
		}
		decks.push({
			...raw,
			name: raw['name'].trim(),
			folder: typeof folder === 'string' ? folder.trim() : '',
			examDate: validExamDate ? examDate : null,
		});
	});
	return decks;
}

/** 保存値から設定を作る（移行 → 整える）。main.ts の loadSettings はこれだけを呼ぶ。例外は投げない */
export function loadSettingsData(saved: unknown): LoadedSettings {
	try {
		const migrated = migrateSettingsData(saved);
		const { settings, resetKeys } = normalizeSettings(migrated.data);
		// 新しい版の設定は保存しないが、どの版を読んだかは残す
		if (migrated.newer && migrated.savedVersion !== null) settings.version = migrated.savedVersion;
		return {
			settings,
			savedVersion: migrated.savedVersion,
			newer: migrated.newer,
			invalid: migrated.invalid,
			resetKeys,
		};
	} catch (error) {
		// 移行の関数の誤りなど（テストで全版を通すので、起きれば実装の誤り）。プラグインは既定値で動かす
		console.error('Study Curve: 設定の移行に失敗しました', error);
		return {
			settings: normalizeSettings({}).settings,
			savedVersion: null,
			newer: false,
			invalid: true,
			resetKeys: [],
		};
	}
}

/** #9 の入り口。呼び出しとテストを保つために残す（移行と整える処理を通した設定を返す） */
export function mergeSettings(saved: unknown): StudyCurveSettings {
	return loadSettingsData(saved).settings;
}

export function queueOptions(settings: StudyCurveSettings): QueueOptions {
	return {
		decks: settings.decks,
		intervals: parseIntervals(settings.intervalsRaw),
		finalSprintDays: settings.finalSprintDays,
		dailyLimit: settings.dailyLimit,
	};
}

export class StudyCurveSettingTab extends PluginSettingTab {
	/**
	 * 設定画面が開いているか。display で true、hide で false（#27）。
	 * 非公開の API（app.setting.activeTab）を使わずに、開いているときだけ描き直すため
	 */
	private shown = false;

	constructor(app: App, private plugin: StudyCurvePlugin) {
		super(app, plugin);
	}

	/** 開いていれば、今の設定で描き直す（同期で設定を読み直したとき。入力中の欄のカーソルは外れる） */
	refreshIfShown(): void {
		// 1.13 以上は getSettingDefinitions から宣言的に描かれるので、update で描き直す
		// （display を呼び直しても描き直されない）
		if (requireApiVersion('1.13.0')) this.update();
		else if (this.shown) this.renderLegacy();
	}

	hide(): void {
		this.shown = false;
		super.hide();
	}

	/**
	 * 設定済みのデッキを編集のダイアログで直す（#26）。target は参照で探す（同じ名前のデッキがあっても取り違えない）
	 */
	private openEdit(target: DeckConfig): void {
		// 説明は開いた時点の件数で出す。確定したときは updateDeck が数え直す（実際に書き換えるのは確定した時点のノート）
		const counts = countNotesByDeck(this.plugin.getIndex().notes);
		const others = this.plugin.settings.decks
			.filter((deck) => deck !== target)
			.map((deck) => deck.name);
		new DeckEditModal(this.app, {
			mode: 'edit',
			initial: { ...target },
			describeName: (name) => {
				const plan = planDeckRename({
					from: target.name,
					to: name.trim(),
					otherDeckNames: others,
					noteCounts: counts,
				});
				return { hint: renameHint(plan), submitLabel: renameSubmitLabel(plan) };
			},
			existingNames: () => {
				const decks = this.plugin.settings.decks;
				// target が設定にない（同期で読み直された、ほかで削除された）なら名前は確かめず、updateDeck の
				// missing に任せる。読み直した設定には target と同じ名前の別のオブジェクトがあり、自分を除けないため
				return decks.includes(target)
					? decks.filter((deck) => deck !== target).map((deck) => deck.name)
					: [];
			},
			onSubmit: async (next) => {
				// 保存の例外はダイアログが理由を出す（設定は元に戻っているので、そのまま押し直せる）
				const result = await this.plugin.actions.updateDeck(target, next);
				// ほかのまとめての処理の最中、設定を保存できない（#22・#27）：何も変えていないので、閉じずに押し直せる。
				// 通知は updateDeck が出す
				if (result === 'busy' || result === 'blocked') return false;
				if (result === 'missing') new Notice(TEXT.deckMissing);
				this.refreshIfShown();
				return true;
			},
		}).open();
	}

	/**
	 * デッキの削除の前に確認する（#25）。ノートがあれば「ノートを残して削除」と「N 件を復習対象から外して削除」から
	 * 選ぶ。target は参照で探す（描いた後に一覧が変わっても、別のデッキを消さない）。
	 * removeDeck は設定の保存までを待ち、ノートを外す処理は待たないので、ダイアログは保存が終わればすぐ閉じる。
	 * busy・blocked のときも閉じる（通知は removeDeck が出す。設定は変わっていないので、もう一度押せばよい）
	 */
	private confirmRemove(target: DeckConfig): void {
		const sharedName = this.plugin.settings.decks.some(
			(deck) => deck !== target && deck.name === target.name,
		);
		const notePaths = this.plugin
			.getIndex()
			.notes.filter((note) => note.deck === target.name)
			.map((note) => note.filePath);
		const { options, unenrollLabel } = buildDeckRemoveConfirm({
			deckName: target.name,
			deckFolder: target.folder,
			notePaths,
			sharedName,
		});
		const run = async (notes: 'keep' | 'unenroll') => {
			const result = await this.plugin.actions.removeDeck(target, notes);
			if (result === 'missing') new Notice(TEXT.deckMissing);
			this.refreshIfShown();
		};
		new ConfirmModal(
			this.app,
			{
				...options,
				// 履歴が消えて戻せないので赤
				...(unenrollLabel !== null && {
					alternative: { label: unenrollLabel, warning: true, run: () => run('unenroll') },
				}),
			},
			() => run('keep'),
		).open();
	}

	/** 整数の欄（#26）。下限は INTEGER_SETTINGS（#27 の読み込みの整える処理と同じ値） */
	private addIntegerSetting(
		setting: Setting,
		key: keyof typeof INTEGER_SETTINGS,
		name: string,
		desc: string,
	): void {
		this.addValidatedText(setting.setName(name).setDesc(desc), {
			value: String(this.plugin.settings[key]),
			// スマホで数字のキーボードを出す。type="number" は 2.5 や 1e3 を受け付け、空と不正を区別できない
			inputMode: 'numeric',
			parse: (raw) => parseIntegerInput(raw, INTEGER_SETTINGS[key].min),
			saved: () => String(this.plugin.settings[key]),
			apply: (value) => {
				this.plugin.settings[key] = value;
			},
		});
	}

	/**
	 * 入力を検証してから保存する欄（#26）。正しくない値は保存せず（今の値のまま）、
	 * 欄の説明の下に理由と保存されている値を出す。黙って別の値に変えない
	 */
	private addValidatedText<T>(
		setting: Setting,
		options: {
			value: string;
			placeholder?: string;
			inputMode?: string;
			parse: (raw: string) => ParseResult<T>;
			/** 保存されている値（エラーの文言に出す） */
			saved: () => string;
			apply: (value: T) => void;
		},
	): void {
		const errorEl = setting.descEl.createDiv({
			cls: 'study-curve-setting-error',
			attr: { 'aria-live': 'polite' },
		});
		setting.addText((text) => {
			if (options.inputMode) text.inputEl.inputMode = options.inputMode;
			if (options.placeholder) text.setPlaceholder(options.placeholder);
			text.setValue(options.value).onChange(async (raw) => {
				const parsed = options.parse(raw);
				if (!parsed.ok) {
					errorEl.setText(TEXT.invalidKeep(parsed.error, options.saved()));
					text.inputEl.setAttr('aria-invalid', 'true');
					return;
				}
				errorEl.setText('');
				text.inputEl.removeAttribute('aria-invalid');
				options.apply(parsed.value);
				await this.plugin.saveSettings();
			});
		});
	}

	/**
	 * Obsidian 1.13 以上で、設定画面の中身と設定の検索に使う（#1）。開くたびと、update のたびに呼ばれる。
	 * 設定画面を作ったとき（起動中）にも呼ばれるので、ここでは Vault を読まない（ノートの件数は描くときに数える）
	 */
	getSettingDefinitions(): SettingDefinitionItem[] {
		const general: SettingDefinitionItem[] = this.generalSections().map((section) => ({
			type: 'group',
			heading: section.heading,
			items: section.rows.map(toDefinition),
		}));
		const deckRows = this.deckRows();
		const addDeck: SettingDefinition = {
			name: TEXT.addDeck,
			desc: deckRows.length === 0 ? `${TEXT.deckIntro}${TEXT.noDecks}` : TEXT.deckIntro,
			render: (setting) => {
				setting.setName(TEXT.addDeck);
				setting.setDesc(deckRows.length === 0 ? `${TEXT.deckIntro}${TEXT.noDecks}` : TEXT.deckIntro);
				this.addCreateDeckButton(setting);
			},
		};
		return [
			...general,
			{ type: 'group', heading: TEXT.deckHeading, items: [...deckRows.map(toDefinition), addDeck] },
		];
	}

	/**
	 * Obsidian 1.13 より古い版で、設定画面を描く。1.13 以上では、getSettingDefinitions が
	 * 空でない配列を返すので呼ばれない（minAppVersion が 1.7.2 なので残す）
	 */
	display(): void {
		this.shown = true;
		this.renderLegacy();
	}

	private renderLegacy(): void {
		const { containerEl } = this;
		containerEl.empty();

		for (const section of this.generalSections()) {
			new Setting(containerEl).setName(section.heading).setHeading();
			for (const row of section.rows) row.build(new Setting(containerEl));
		}

		new Setting(containerEl).setName(TEXT.deckHeading).setHeading();
		containerEl.createEl('p', { cls: 'setting-item-description', text: TEXT.deckIntro });
		const deckRows = this.deckRows();
		if (deckRows.length === 0) {
			containerEl.createEl('p', { cls: 'setting-item-description', text: TEXT.noDecks });
		}
		for (const row of deckRows) row.build(new Setting(containerEl));
		this.addCreateDeckButton(new Setting(containerEl));
	}

	/** デッキの一覧より上の欄（復習間隔、復習ノート） */
	private generalSections(): SettingSection[] {
		const defaultIntervals = formatIntervals(DEFAULT_INTERVALS);
		return [
			{
				heading: TEXT.intervalsHeading,
				rows: [
					{
						name: 'ステージごとの間隔（日）',
						desc: TEXT.intervalsDesc(defaultIntervals),
						build: (setting) =>
							// 入力欄の文字は書き換えない（入力中にカーソルが飛ばないように）。そろえた形は次に開いたときに出る
							this.addValidatedText(
								setting
									.setName('ステージごとの間隔（日）')
									.setDesc(TEXT.intervalsDesc(defaultIntervals)),
								{
									value: this.plugin.settings.intervalsRaw,
									placeholder: defaultIntervals,
									parse: parseIntervalsInput,
									saved: () => this.plugin.settings.intervalsRaw || TEXT.blankValue,
									apply: (value) => {
										this.plugin.settings.intervalsRaw = value;
									},
								},
							),
					},
					this.integerRow('dailyLimit', '1日に出す上限', '復習キューに並べる最大件数。0で無制限。'),
					this.integerRow(
						'finalSprintDays',
						'直前総ざらいの日数',
						'試験日までこの日数を切ったデッキは、予定日に関係なく全ノートを復習キューに出す。',
					),
					this.integerRow(
						'forecastDays',
						'予定グラフの日数',
						'復習ボードと study-forecast ブロックで先を見る日数。',
					),
					this.toggleRow(
						'autoAdvance',
						'採点したら次のノートを開く',
						'復習ボードで☆◯△✗を押した直後に、キューの次のノートを開く。',
					),
					// 保存でインデックスを捨てて描き直すので、ステータスバーもそこで出し入れされる
					this.toggleRow('showStatusBar', TEXT.statusBarName, TEXT.statusBarDesc),
				],
			},
			{
				heading: TEXT.noteHeading,
				rows: [
					this.toggleRow('clearChecksOnGrade', TEXT.clearChecksName, TEXT.clearChecksDesc),
					{
						// トグルが OFF でも表示する（出し分けのために設定画面を描き直さない）
						name: TEXT.checkSectionName,
						desc: TEXT.checkSectionDesc,
						build: (setting) => {
							setting
								.setName(TEXT.checkSectionName)
								.setDesc(TEXT.checkSectionDesc)
								.addText((text) =>
									text
										.setPlaceholder(DEFAULT_SETTINGS.checkSectionHeading)
										.setValue(this.plugin.settings.checkSectionHeading)
										.onChange(async (value) => {
											this.plugin.settings.checkSectionHeading = value.trim();
											await this.plugin.saveSettings();
										}),
								);
						},
					},
					{
						name: TEXT.templateName,
						desc: TEXT.templateDesc,
						build: (setting) => this.buildTemplateSetting(setting),
					},
					{
						name: TEXT.aiPromptName,
						desc: TEXT.aiPromptDesc,
						build: (setting) => this.buildAiPromptSetting(setting),
					},
				],
			},
		];
	}

	private integerRow(key: keyof typeof INTEGER_SETTINGS, name: string, desc: string): SettingRow {
		return { name, desc, build: (setting) => this.addIntegerSetting(setting, key, name, desc) };
	}

	private toggleRow(
		key: 'autoAdvance' | 'showStatusBar' | 'clearChecksOnGrade',
		name: string,
		desc: string,
	): SettingRow {
		return {
			name,
			desc,
			build: (setting) => {
				setting
					.setName(name)
					.setDesc(desc)
					.addToggle((toggle) =>
						toggle.setValue(this.plugin.settings[key]).onChange(async (value) => {
							this.plugin.settings[key] = value;
							await this.plugin.saveSettings();
						}),
					);
			},
		};
	}

	private buildTemplateSetting(setting: Setting): void {
		setting.setName(TEXT.templateName).setDesc(TEXT.templateDesc);
		const templateWarning = setting.descEl.createDiv({ cls: 'study-curve-form-error' });
		// 1文字ごとに確かめると入力の途中で警告が出るので、開いたときと入力欄から離れたとき、候補を選んだときに確かめる
		const checkTemplate = (value: string) => {
			const missing = value.trim() !== '' && findNoteTemplate(this.app, value) === null;
			templateWarning.setText(missing ? TEXT.templateMissing : '');
		};
		setting.addText((text) => {
			text
				.setPlaceholder(TEXT.templatePlaceholder)
				.setValue(this.plugin.settings.noteTemplatePath)
				.onChange(async (value) => {
					this.plugin.settings.noteTemplatePath = value.trim();
					await this.plugin.saveSettings();
				});
			text.inputEl.addEventListener('blur', () => checkTemplate(text.getValue()));
			new FileSuggest(this.app, text.inputEl, () => checkTemplate(text.getValue()));
		});
		checkTemplate(this.plugin.settings.noteTemplatePath);
	}

	/**
	 * 「AI 用のプロンプトの指示文」（#3）。空欄なら内蔵の指示文を使うので、プレースホルダーに全文を出す。
	 * ボタンは、少しだけ直したい人が全文を打ち直さずに済むように、内蔵の指示文を欄に入れる。
	 * 内蔵の指示文に戻したいときは、欄を空にする
	 */
	private buildAiPromptSetting(setting: Setting): void {
		setting.setName(TEXT.aiPromptName).setDesc(TEXT.aiPromptDesc);
		setting.settingEl.addClass('study-curve-setting-textarea');
		let area: TextAreaComponent | null = null;
		setting.addTextArea((text) => {
			area = text;
			text.inputEl.rows = 8;
			text
				.setPlaceholder(DEFAULT_AI_PROMPT_TEMPLATE)
				.setValue(this.plugin.settings.aiPromptTemplate)
				.onChange(async (value) => {
					// 前後の空白も書いたとおりに残す（空かどうかは使うときに trim で判定する）
					this.plugin.settings.aiPromptTemplate = value;
					await this.plugin.saveSettings();
				});
		});
		const fill = async () => {
			this.plugin.settings.aiPromptTemplate = DEFAULT_AI_PROMPT_TEMPLATE;
			// 同期で設定画面が描き直されていると、この欄はもう画面にない。そのときは描き直して新しい欄に出す
			if (area?.inputEl.isConnected) area.setValue(DEFAULT_AI_PROMPT_TEMPLATE);
			else this.refreshIfShown();
			await this.plugin.saveSettings();
		};
		setting.addExtraButton((button) =>
			button
				.setIcon('file-input')
				.setTooltip(TEXT.aiPromptFill)
				.onClick(() => {
					// 自分で書いた指示文があるときは、誤タップで失わないように確認する
					const current = this.plugin.settings.aiPromptTemplate;
					if (current.trim() === '' || current === DEFAULT_AI_PROMPT_TEMPLATE) {
						void fill();
						return;
					}
					new ConfirmModal(
						this.app,
						{
							title: TEXT.aiPromptOverwriteTitle,
							message: TEXT.aiPromptOverwriteMessage,
							confirmLabel: TEXT.aiPromptOverwriteConfirm,
							warning: true,
						},
						async () => {
							// 確認を開いているあいだに同期で指示文が変わっていたら、届いた指示文を消さないように上書きしない
							if (this.plugin.settings.aiPromptTemplate !== current) {
								new Notice(TEXT.aiPromptChanged);
								return;
							}
							await fill();
						},
					).open();
				}),
		);
	}

	/**
	 * 設定済みのデッキの行。行は表示だけにし、直すのは編集のダイアログで行う（入力の途中の値を保存しない。#26）。
	 * ノートの件数と警告は、最初の行を描くときに一度だけ数える（getSettingDefinitions は起動中にも呼ばれるため、
	 * 行を作るだけでは Vault を読まない）。件数は描いた時点のもの
	 * （インデックスの変化で描き直すと、入力中の欄のカーソルが飛ぶため）
	 */
	private deckRows(): SettingRow[] {
		const decks = this.plugin.settings.decks;
		let summary: { counts: Map<string, number>; warnings: ReturnType<typeof deckListWarnings>; today: string } | null =
			null;
		const summarize = () => {
			summary ??= {
				counts: countNotesByDeck(this.plugin.getIndex().notes),
				// ダイアログのフォルダの警告（DeckEditModal）と同じく、保存するときと同じ整え方をしてから確かめる
				warnings: deckListWarnings(
					decks,
					(folder) =>
						this.app.vault.getAbstractFileByPath(normalizeFolderInput(folder)) instanceof TFolder,
				),
				today: todayISO(),
			};
			return summary;
		};
		return decks.map((deck, index) => {
			const name = deck.name.trim() === '' ? TEXT.unnamed : deck.name;
			return {
				name,
				desc: deck.folder,
				build: (setting) => {
					const { counts, warnings, today } = summarize();
					setting
						.setName(name)
						.setDesc(
							createFragment((fragment) => {
								fragment.createDiv({
									cls: 'study-curve-deck-summary',
									text: TEXT.deckSummary(
										deck.folder === '' ? TEXT.noFolder : deck.folder,
										examDateLabel(deck.examDate, today),
										counts.get(deck.name) ?? 0,
									),
								});
								for (const warning of warnings[index] ?? []) {
									fragment.createDiv({ cls: 'study-curve-deck-row-warning', text: warning.message });
								}
							}),
						)
						.addExtraButton((button) =>
							button
								.setIcon('pencil')
								.setTooltip(TEXT.edit)
								.onClick(() => this.openEdit(deck)),
						)
						.addExtraButton((button) =>
							button
								.setIcon('trash')
								.setTooltip(TEXT.removeDeck)
								.onClick(() => this.confirmRemove(deck)),
						);
					setting.settingEl.addClass('study-curve-deck-row');
				},
			};
		});
	}

	private addCreateDeckButton(setting: Setting): void {
		setting.addButton((button) =>
			button
				.setButtonText(TEXT.addDeck)
				.setCta()
				.onClick(() => {
					// 仮の名前のデッキは作らず、ボードの案内と同じダイアログで名前などを入れてもらう
					new DeckEditModal(this.app, {
						mode: 'create',
						existingNames: () => this.plugin.settings.decks.map((deck) => deck.name),
						onSubmit: async (deck) => {
							const added = await this.plugin.actions.addDecks([deck]);
							if (added === null) return false; // 保存に失敗（通知は actions が出す）
							if (added > 0) new Notice(TEXT.deckCreated(deck.name));
							this.refreshIfShown();
							return true;
						},
					}).open();
				}),
		);
	}
}

/** 設定画面の1行を、Obsidian 1.13 以上の宣言的な定義にする（#1） */
function toDefinition(row: SettingRow): SettingDefinition {
	return { name: row.name, desc: row.desc, render: (setting) => row.build(setting) };
}
