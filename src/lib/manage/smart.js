// ============================================================
// smart.js — "שורה חכמה" של /manage: משפט חופשי בעברית (מוקלד או מוכתב)
// הופך לרשומה מוכנה: לקוח, משימה או תנועה כספית.
//   "דני 050-1234567 לחזור מחר"    → לקוח עם טלפון ותאריך חזרה
//   "שילמתי 350 דלק"               → הוצאה
//   "פגישה עם רואה חשבון ביום שני ב-10" → משימה עם תאריך ושעה
// בדיקה עצמית: node src/lib/manage/smart.test.mjs
// shortcut: כללים קבועים ולא מודל שפה; ניסוח שלא מזוהה הופך למשימה עם הטקסט
// כמו שהוא. לשדרג למודל כשיהיה מפתח API לאתר.
// ============================================================

import { parsePhoneIL } from '../phoneIL.js';

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const MARK = '\u0001'; // המקום שבו עמד הטלפון: לפניו השם, אחריו ההערה

/** @param {string} d YYYY-MM-DD @param {number} n */
export const addDays = (d, n) =>
	new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** @param {string} s */
const num = (s) => Number(s.replace(/,/g, ''));

/** "ב-4" בפי בעל עסק = 16:00 @param {string} h @param {string} [m] */
const clock = (h, m = '00') => {
	const n = Number(h);
	if (n > 23 || Number(m) > 59) return '';
	return `${String(n < 8 ? n + 12 : n).padStart(2, '0')}:${m}`;
};

/**
 * @param {string} input
 * @param {string} today YYYY-MM-DD
 * @param {string[]} [names] שמות לקוחות וספקים קיימים, לזיהוי "קשור ל"
 * @returns {{collection: 'clients'|'tasks'|'money', preset: Record<string, any>} | null}
 */
export function parseSmart(input, today, names = []) {
	let s = ` ${String(input ?? '')
		.replace(/\s+/g, ' ')
		.trim()} `;
	if (!s.trim()) return null;
	/** @param {RegExp} re @param {string} [put] */
	const take = (re, put = ' ') => {
		const m = s.match(re);
		if (m) s = s.replace(m[0], put);
		return m;
	};

	const ph = take(/(?:\+?972[-\s]?|0)\d(?:[-\s]?\d){7,9}/, ` ${MARK} `);
	const parsed = ph ? parsePhoneIL(ph[0]) : null;
	const phone = ph ? (parsed?.ok && parsed.pretty) || ph[0].trim() : '';

	let time = '';
	const hm = take(/(?:בשעה |ב-?)?(\d{1,2}):(\d{2})/);
	if (hm) time = clock(hm[1], hm[2]);

	let amount = /** @type {number|''} */ ('');
	const cur =
		take(new RegExp(`(${NUM})\\s*(?:₪|ש"ח|ש״ח|שח|שקל(?:ים)?)`)) ??
		take(new RegExp(`₪\\s*(${NUM})`));
	if (cur) amount = num(cur[1]);

	let date = '';
	const rel = /** @type {[RegExp, number][]} */ ([
		[/מחרתיים/, 2],
		[/מחר/, 1],
		[/היום/, 0],
		[/ב?שבוע הבא/, 7],
		[/בעוד שבועיים/, 14],
		[/בעוד שבוע/, 7],
		[/בעוד חודש/, 30]
	]);
	for (const [re, n] of rel) {
		if (!date && take(re)) date = addDays(today, n);
	}
	const inDays = !date && take(/בעוד (\d{1,3}) ימים/);
	if (inDays) date = addDays(today, Number(inDays[1]));
	const wd = !date && take(new RegExp(`ב?יום (${DAYS.join('|')})(?![א-ת])`));
	if (wd) {
		const now = new Date(`${today}T12:00:00Z`).getUTCDay();
		date = addDays(today, (DAYS.indexOf(wd[1]) - now + 7) % 7 || 7);
	}
	const dm = !date && take(/(?:ב-?)?(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?(?![\d.])/);
	if (dm) {
		const [d, m] = [Number(dm[1]), Number(dm[2])];
		if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
			const y = dm[3]
				? Number(dm[3].length === 2 ? `20${dm[3]}` : dm[3])
				: Number(today.slice(0, 4));
			date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
			if (!dm[3] && date < today) date = `${y + 1}${date.slice(4)}`;
		}
	}

	if (!time) {
		const h = take(/בשעה (\d{1,2})(?!\d)/) ?? take(/(?<![א-ת])ב-(\d{1,2})(?![\d.,])/);
		if (h) time = clock(h[1]);
	}

	const spent = take(/(?<![א-ת])(?:שילמתי|קניתי|הוצאתי|הוצאה)(?![א-ת])/);
	const iOwe = !spent && take(/(?<![א-ת])אני חייבת? (?=\S)/);
	const owedMe = take(/(?<![א-ת])חייב(?:ת|ים)? לי(?![א-ת])/);
	const got =
		!spent && !iOwe && take(/(?<![א-ת])(?:קיבלתי|הכנסה|הרווחתי|שילם|שילמה|שילמו)(?![א-ת])/);
	const verb = spent || iOwe || owedMe || got;
	if (verb && amount === '') {
		const bare = take(new RegExp(`(?<![\\d.])(${NUM})(?![\\d.])`));
		if (bare) amount = num(bare[1]);
	}

	const tidy = (/** @type {string} */ t) =>
		t
			.replace(/\s+/g, ' ')
			.replace(/^[\s\-–,.:]+|[\s\-–,.:]+$/g, '')
			.replace(/ (?:ב|ל|עד|על)$/, '');
	const party =
		names.filter((n) => n && s.includes(n)).sort((a, b) => b.length - a.length)[0] ?? '';

	if (verb && amount !== '') {
		const out = Boolean(spent || iOwe);
		const unpaid = Boolean(iOwe || owedMe);
		const kind = out ? 'הוצאה' : 'הכנסה';
		return {
			collection: 'money',
			preset: {
				title: tidy(s.replace(MARK, ' ')) || party || kind,
				amount,
				kind,
				date: unpaid ? today : date || today,
				status: unpaid ? 'טרם שולם' : 'שולם',
				due: unpaid ? date : '',
				party
			}
		};
	}

	if (ph) {
		const [before, after = ''] = s.split(MARK).map(tidy);
		return {
			collection: 'clients',
			preset: {
				name: before || after.split(' ').slice(0, 2).join(' ') || phone,
				phone,
				followUp: date,
				value: amount,
				notes: [before ? after : after.split(' ').slice(2).join(' '), time && `שעה ${time}`]
					.filter(Boolean)
					.join(' · ')
			}
		};
	}

	if (amount !== '') {
		return {
			collection: 'money',
			preset: {
				title: tidy(s) || party || 'הכנסה',
				amount,
				kind: 'הכנסה',
				date: date || today,
				status: 'שולם',
				party
			}
		};
	}

	const title = tidy(s);
	if (!title) return null;
	return {
		collection: 'tasks',
		preset: {
			title,
			due: date || (time ? today : ''),
			time,
			party,
			priority: /דחוף/.test(title) ? 'דחופה' : 'רגילה'
		}
	};
}
