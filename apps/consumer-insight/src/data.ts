/**
 * ConsumerInsight 消费者评论数据的导入、清洗与基础统计。
 *
 * 分三层，彼此不耦合：
 *   1. 导入层 parseReviews / loadReviews：读文件、判格式、校验必要字段，统一转成 Review。
 *   2. 清洗层 cleanReviews：判定有效性与重复、归一字段类型；正文默认原样保留。
 *   3. 统计层 computeStats：有效评论数、商品数、平均评分、评分分布。
 *
 * 三个约定：
 *   - Review 是全员共用的接口，这里不增加也不减少字段。
 *   - content 默认逐字保留原文，供下游做证据引用与人工校验；需要干净文本时调用 cleanContent()
 *     或在 cleanReviews 里显式开启 normalizeContent，清洗结果不写回 Review。
 *   - 出错一律返回判别联合，不抛异常，调用方看 result.ok 就能分流；清洗后为空同样算失败。
 */
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

export interface Review {
	id: string;
	productId: string;
	productName: string;
	content: string;
	rating?: number;
	timestamp?: string;
	verifiedPurchase?: boolean;
}

export interface ReviewStats {
	total: number;
	productCount: number;
	averageRating: number;
	ratingDistribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export type ImportErrorCode =
	| "file-not-found"
	| "read-failed"
	| "unsupported-format"
	| "empty-input"
	| "missing-field"
	| "malformed-csv"
	| "invalid-record"
	| "empty-result";

export interface ImportError {
	code: ImportErrorCode;
	message: string;
	line?: number;
}

export type ImportWarningCode =
	| "blank-content"
	| "noise-only-content"
	| "duplicate-review"
	| "duplicate-content"
	| "invalid-rating"
	| "invalid-timestamp"
	| "invalid-verified-purchase"
	| "content-has-url";

export interface ImportWarning {
	code: ImportWarningCode;
	message: string;
	line?: number;
}

export type ImportResult =
	| { ok: true; reviews: Review[]; stats: ReviewStats; warnings: ImportWarning[] }
	| { ok: false; error: ImportError };

export type ReviewFormat = "csv" | "json";

const FIELDS = ["id", "productId", "productName", "content", "rating", "timestamp", "verifiedPurchase"] as const;
type Field = (typeof FIELDS)[number];
/** 逐行必须非空：缺了这三列，这条记录连身份都没有。 */
const REQUIRED_FIELDS: readonly Field[] = ["id", "productId", "productName"];
/** 表头必须存在：content 允许整行为空，但整列不能没有。 */
const REQUIRED_COLUMNS: readonly Field[] = ["id", "productId", "productName", "content"];

const MARKER = /\[\[[A-Z][A-Z0-9_]*:[^[\]\r\n]*\]\]/g;
const LINE_BREAK_TAG = /<br\s*\/?>/gi;
const DECORATION = /(?<!\S)(?:\*{3,}|_{3,}|={3,}|~{3,}|#{3,}|\|{2,})(?!\S)/g;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

/** 同一个模式要建两个实例：带 g 的用于替换，不带的用于 test，避免 lastIndex 串味。 */
const URL_SOURCE = String.raw`(?:https?:\/\/|www\.)[^\s<>"'“”]+`;
const URL_PATTERN = new RegExp(URL_SOURCE, "gi");
const URL_TEST = new RegExp(URL_SOURCE, "i");

const EMOJI_SOURCE = String.raw`(?:[\u{1F1E6}-\u{1F1FF}]{2}|[#*0-9]\uFE0F?\u20E3|[\u{1F300}-\u{1FAFF}\u2600-\u27BF]\uFE0F?[\u{1F3FB}-\u{1F3FF}]?(?:\u200D[\u{1F300}-\u{1FAFF}\u2600-\u27BF]\uFE0F?[\u{1F3FB}-\u{1F3FF}]?)*)`;
const EMOJI = new RegExp(EMOJI_SOURCE, "gu");
const EMOJI_TEST = new RegExp(EMOJI_SOURCE, "u");

const EMOTICON = /[:;=8][-^']?[)(DPp/]|<3|[★☆♥♡]/u;
/** 任何语言的文字都算有效内容；中文、日文、阿拉伯文都在 \p{L} 里。 */
const HAS_LETTER = /\p{L}/u;

const CHARACTER_MAP: Record<string, string> = {
	"“": '"',
	"”": '"',
	"‘": "'",
	"’": "'",
	"–": "-",
	"—": "-",
	"•": " ",
};

/** 只做字符与空白层面的归一，不改写句子，也不翻译。 */
export function cleanContent(input: string): string {
	const text = input
		.normalize("NFC")
		.replace(MARKER, " ")
		.replace(LINE_BREAK_TAG, " ")
		.replace(URL_PATTERN, " ")
		.replace(DECORATION, " ")
		.replace(/[“”‘’–—•]/g, (character: string) => CHARACTER_MAP[character] ?? character)
		.replace(EMOJI, (match: string) => ` ${match} `);
	return text.replace(/\s+/g, " ").trim();
}

function asText(value: unknown): string {
	if (typeof value === "string") {
		return value;
	}
	if (typeof value === "number" || typeof value === "boolean") {
		return String(value);
	}
	return "";
}

function normalizeRating(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5) {
		return value;
	}
	if (typeof value === "string") {
		const matched = /^([1-5])(?:\.0+)?$/.exec(value.trim());
		if (matched) {
			return Number(matched[1]);
		}
	}
	return undefined;
}

function normalizeVerifiedPurchase(value: unknown): boolean | undefined {
	if (typeof value === "boolean") {
		return value;
	}
	if (typeof value === "string") {
		const normalized = value.trim().toLowerCase();
		if (normalized === "true" || normalized === "1" || normalized === "y" || normalized === "yes") {
			return true;
		}
		if (normalized === "false" || normalized === "0" || normalized === "n" || normalized === "no") {
			return false;
		}
	}
	return undefined;
}

function normalizeTimestamp(value: unknown): string | undefined {
	const text = asText(value).trim();
	return ISO_TIMESTAMP.test(text) ? text : undefined;
}

/** RFC 4180：支持引号包裹、双引号转义、CRLF 与 LF。结尾仍处于引号内即视为格式错误。 */
function parseCsvRows(text: string): { rows: string[][]; unclosedQuote: boolean } {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = "";
	let inQuotes = false;

	for (let index = 0; index < text.length; index++) {
		const character = text[index];

		if (inQuotes) {
			if (character === '"') {
				if (text[index + 1] === '"') {
					field += '"';
					index++;
				} else {
					inQuotes = false;
				}
			} else {
				field += character;
			}
			continue;
		}

		if (character === '"') {
			inQuotes = true;
			continue;
		}
		if (character === ",") {
			row.push(field);
			field = "";
			continue;
		}
		if (character === "\r" || character === "\n") {
			if (character === "\r" && text[index + 1] === "\n") {
				index++;
			}
			row.push(field);
			rows.push(row);
			row = [];
			field = "";
			continue;
		}
		field += character;
	}

	if (field.length > 0 || row.length > 0) {
		row.push(field);
		rows.push(row);
	}
	return { rows, unclosedQuote: inQuotes };
}

function csvToRecords(
	text: string,
): { ok: true; records: Record<string, string>[] } | { ok: false; error: ImportError } {
	const parsed = parseCsvRows(text);
	if (parsed.unclosedQuote) {
		return {
			ok: false,
			error: { code: "malformed-csv", message: "引号未闭合，请检查双引号是否成对" },
		};
	}

	const rows = parsed.rows.filter((row) => row.some((cell) => cell.trim().length > 0));
	if (rows.length === 0) {
		return { ok: false, error: { code: "empty-input", message: "CSV 没有表头，也没有数据行" } };
	}

	const header = rows[0].map((cell) => cell.trim());
	const missing = REQUIRED_COLUMNS.filter((field) => !header.includes(field));
	if (missing.length > 0) {
		return {
			ok: false,
			error: { code: "missing-field", message: `表头缺少必填字段：${missing.join("、")}`, line: 1 },
		};
	}

	const records: Record<string, string>[] = [];
	for (let index = 1; index < rows.length; index++) {
		const row = rows[index];
		if (row.length !== header.length) {
			return {
				ok: false,
				error: {
					code: "malformed-csv",
					message: `第 ${index + 1} 行有 ${row.length} 列，表头有 ${header.length} 列`,
					line: index + 1,
				},
			};
		}
		const record: Record<string, string> = {};
		for (const field of FIELDS) {
			const column = header.indexOf(field);
			record[field] = column >= 0 ? row[column] : "";
		}
		records.push(record);
	}
	return { ok: true, records };
}

function jsonToRecords(
	text: string,
): { ok: true; records: Record<string, unknown>[] } | { ok: false; error: ImportError } {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
	} catch (error) {
		return {
			ok: false,
			error: { code: "invalid-record", message: `JSON 解析失败：${(error as Error).message}` },
		};
	}

	const list = Array.isArray(parsed)
		? parsed
		: typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { reviews?: unknown }).reviews)
			? (parsed as { reviews: unknown[] }).reviews
			: null;

	if (list === null) {
		return {
			ok: false,
			error: { code: "invalid-record", message: "JSON 顶层应为评论数组，或形如 { reviews: [...] }" },
		};
	}

	const records: Record<string, unknown>[] = [];
	for (let index = 0; index < list.length; index++) {
		const item = list[index];
		if (typeof item !== "object" || item === null || Array.isArray(item)) {
			return {
				ok: false,
				error: { code: "invalid-record", message: "评论条目必须是对象", line: index + 1 },
			};
		}
		records.push(item as Record<string, unknown>);
	}
	return { ok: true, records };
}

function looksLikeNoise(text: string): boolean {
	if (HAS_LETTER.test(text)) {
		return false;
	}
	return !(EMOJI_TEST.test(text) || EMOTICON.test(text));
}

export interface CleanOptions {
	/** 把清洗后的正文写回 Review.content。默认 false，逐字保留原文以支持证据溯源。 */
	normalizeContent?: boolean;
	/** 第一条记录在源文件中的行号，用于错误定位。 */
	firstLine?: number;
}

/** 清洗一步：空正文丢弃、噪声丢弃、同商品去重、字段类型归一。正文默认原样保留。 */
export function cleanReviews(records: Record<string, unknown>[], options: CleanOptions = {}): ImportResult {
	const { normalizeContent = false, firstLine = 2 } = options;
	const warnings: ImportWarning[] = [];
	const kept: Review[] = [];
	const seenRowKeys = new Set<string>();
	const seenIds = new Set<string>();
	/** 去重口径是「同一商品 + 同一正文」，不同商品的同款评论各自独立，不会被互相吞掉。 */
	const byProductContent = new Map<string, Review>();

	for (let index = 0; index < records.length; index++) {
		const record = records[index];
		const line = firstLine + index;
		const rawContent = asText(record.content);
		const id = asText(record.id).trim();
		const productId = asText(record.productId).trim();
		const productName = asText(record.productName).trim();

		if (rawContent.trim().length === 0) {
			warnings.push({ code: "blank-content", message: `正文为空，id=${id || "(空)"}`, line });
			continue;
		}

		const normalizedContent = cleanContent(rawContent);
		if (looksLikeNoise(normalizedContent)) {
			warnings.push({ code: "noise-only-content", message: `正文清洗后无有效文字，id=${id || "(空)"}`, line });
			continue;
		}

		const rowKey = FIELDS.map((field) => asText(record[field])).join("\u0000");
		if (seenRowKeys.has(rowKey)) {
			warnings.push({ code: "duplicate-review", message: `整行重复，id=${id}`, line });
			continue;
		}
		seenRowKeys.add(rowKey);

		if (seenIds.has(id)) {
			warnings.push({ code: "duplicate-review", message: `id 重复，保留首条，id=${id}`, line });
			continue;
		}
		seenIds.add(id);

		if (URL_TEST.test(rawContent)) {
			warnings.push({ code: "content-has-url", message: `正文含链接，原文保留，id=${id}`, line });
		}

		const review: Review = {
			id,
			productId,
			productName,
			content: normalizeContent ? normalizedContent : rawContent,
		};

		const rating = normalizeRating(record.rating);
		if (rating === undefined && asText(record.rating).trim().length > 0) {
			warnings.push({ code: "invalid-rating", message: `评分不是 1-5，已置空，id=${id}`, line });
		}
		if (rating !== undefined) {
			review.rating = rating;
		}

		const timestamp = normalizeTimestamp(record.timestamp);
		if (timestamp === undefined && asText(record.timestamp).trim().length > 0) {
			warnings.push({ code: "invalid-timestamp", message: `时间戳不是 ISO 8601 UTC，已置空，id=${id}`, line });
		}
		if (timestamp !== undefined) {
			review.timestamp = timestamp;
		}

		const verifiedPurchase = normalizeVerifiedPurchase(record.verifiedPurchase);
		if (verifiedPurchase === undefined && asText(record.verifiedPurchase).trim().length > 0) {
			warnings.push({
				code: "invalid-verified-purchase",
				message: `verifiedPurchase 不是布尔值，已置空，id=${id}`,
				line,
			});
		}
		if (verifiedPurchase !== undefined) {
			review.verifiedPurchase = verifiedPurchase;
		}

		const contentKey = `${productId}\u0000${normalizedContent}`;
		const existing = byProductContent.get(contentKey);
		if (existing === undefined) {
			byProductContent.set(contentKey, review);
			kept.push(review);
			continue;
		}
		if (review.id < existing.id) {
			warnings.push({
				code: "duplicate-content",
				message: `同一商品下正文重复，保留 id 较小的 ${review.id}，丢弃 ${existing.id}`,
				line,
			});
			byProductContent.set(contentKey, review);
			const position = kept.indexOf(existing);
			kept[position] = review;
			continue;
		}
		warnings.push({
			code: "duplicate-content",
			message: `同一商品下正文重复，保留 id 较小的 ${existing.id}，丢弃 ${review.id}`,
			line,
		});
	}

	if (kept.length === 0) {
		return {
			ok: false,
			error: {
				code: "empty-result",
				message: `清洗后没有有效评论，已中止后续分析（输入 ${records.length} 条，全部被过滤）`,
			},
		};
	}

	return { ok: true, reviews: kept, stats: computeStats(kept), warnings };
}

export function computeStats(reviews: readonly Review[]): ReviewStats {
	const ratingDistribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
	let rated = 0;

	for (const review of reviews) {
		const rating = review.rating;
		if (rating === undefined) {
			continue;
		}
		ratingDistribution[rating as 1 | 2 | 3 | 4 | 5] += 1;
		rated += 1;
	}

	const total = reviews.length;
	const productCount = new Set(reviews.map((review) => review.productId)).size;
	const averageRating =
		rated === 0
			? 0
			: Math.round(
					(Object.entries(ratingDistribution).reduce((sum, [star, count]) => sum + Number(star) * count, 0) /
						rated) *
						10000,
				) / 10000;

	return { total, productCount, averageRating, ratingDistribution };
}

/** 解析已经读进内存的文本，方便测试，也方便以后接 HTTP 或剪贴板输入。 */
export function parseReviews(input: string, format: ReviewFormat): ImportResult {
	const text = input.replace(/^\uFEFF/, "");
	if (text.trim().length === 0) {
		return { ok: false, error: { code: "empty-input", message: "输入内容为空" } };
	}

	const converted = format === "csv" ? csvToRecords(text) : jsonToRecords(text);
	if (!converted.ok) {
		return converted;
	}

	for (let index = 0; index < converted.records.length; index++) {
		const record = converted.records[index];
		const missing = REQUIRED_FIELDS.filter((field) => asText(record[field]).trim().length === 0);
		if (missing.length > 0) {
			return {
				ok: false,
				error: {
					code: "missing-field",
					message: `必填字段为空：${missing.join("、")}`,
					line: index + (format === "csv" ? 2 : 1),
				},
			};
		}
	}

	return cleanReviews(converted.records, { firstLine: format === "csv" ? 2 : 1 });
}

function detectFormat(path: string): ReviewFormat | undefined {
	const extension = extname(path).toLowerCase();
	if (extension === ".csv") {
		return "csv";
	}
	if (extension === ".json") {
		return "json";
	}
	return undefined;
}

/** 读文件入口。文件不存在、扩展名不支持、读失败，都走 ImportResult 的失败分支。 */
export async function loadReviews(path: string): Promise<ImportResult> {
	const format = detectFormat(path);
	if (format === undefined) {
		return {
			ok: false,
			error: { code: "unsupported-format", message: `仅支持 .csv 与 .json，收到 ${extname(path) || "(无扩展名)"}` },
		};
	}

	let text: string;
	try {
		text = await readFile(path, "utf8");
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT") {
			return { ok: false, error: { code: "file-not-found", message: `文件不存在：${path}` } };
		}
		return { ok: false, error: { code: "read-failed", message: `读取失败：${(error as Error).message}` } };
	}

	return parseReviews(text, format);
}
