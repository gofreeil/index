// ============================================================
// schema.js — מבנה "ניהול העסק" (/manage): הלשוניות, השדות וההתאמות.
//
// הבחירה בשדות נלקחה ממה שחוזר בכלי הקוד הפתוח המוכרים לעסק קטן
// (Twenty, EspoCRM, Krayin, Monica — לקוחות ושלבי מכירה; Invoice Ninja,
// Akaunting, Crater — הצעות מחיר, הוצאות ותשלומים; Dolibarr, ERPNext — ספקים
// ומלאי). משותף לדפדפן ולשרת: אותה התאמה בשני הצדדים.
//
// הכלל: קלט לא חוקי לא מפיל שמירה — מתאימים (חיתוך, מספר מטקסט) ושומרים.
// רק שדה חובה ריק עוצר, עם הודעה ליד כפתור השמירה.
// ============================================================

/**
 * @typedef {Object} Field
 * @property {string} key
 * @property {string} label
 * @property {'text'|'tel'|'email'|'url'|'textarea'|'date'|'time'|'number'|'select'} type
 * @property {boolean} [required]
 * @property {string[]} [options]  לשדה select; הראשון הוא ברירת המחדל
 * @property {string[]} [suggest]  הצעות לשדה טקסט (datalist)
 * @property {string} [hint]       הסבר (טופטיפ; בנייד — סימן ?)
 */

/**
 * @typedef {Object} Module
 * @property {string} id
 * @property {string} icon
 * @property {string} label
 * @property {string} one        שם של רשומה אחת
 * @property {string} hint       מה הלשונית עושה
 * @property {string} title      מפתח השדה שהוא כותרת הרשומה
 * @property {Field[]} fields
 */

export const CLIENT_STAGES = ['ליד חדש', 'בטיפול', 'הוצעה הצעה', 'לקוח', 'לא רלוונטי'];
export const QUOTE_STATUS = ['טיוטה', 'נשלחה', 'אושרה', 'נדחתה'];
const PAY_METHODS = ['', 'מזומן', 'ביט / פייבוקס', 'העברה בנקאית', 'אשראי', "צ'ק", 'אחר'];

/** @type {Module[]} */
export const MODULES = [
	{
		id: 'clients',
		icon: '👥',
		label: 'לקוחות',
		one: 'לקוח',
		hint: 'כל מי שהתעניין או קנה: באיזה שלב הוא, מה נאמר ומתי לחזור אליו',
		title: 'name',
		fields: [
			{ key: 'name', label: 'שם', type: 'text', required: true },
			{ key: 'phone', label: 'טלפון', type: 'tel' },
			{
				key: 'stage',
				label: 'שלב',
				type: 'select',
				options: CLIENT_STAGES,
				hint: 'איפה הלקוח עומד בדרך לקנייה'
			},
			{
				key: 'followUp',
				label: 'לחזור אליו בתאריך',
				type: 'date',
				hint: 'ביום הזה הלקוח עולה לראש "היום" ונשלח אליכם SMS בבוקר'
			},
			{ key: 'value', label: 'שווי משוער ₪', type: 'number' },
			{
				key: 'source',
				label: 'איך הגיע',
				type: 'text',
				suggest: ['מדריך בעלי המקצוע', 'המלצה', 'וואטסאפ', 'פייסבוק', 'גוגל', 'עבר ליד']
			},
			{ key: 'email', label: 'אימייל', type: 'email' },
			{ key: 'address', label: 'כתובת', type: 'text' },
			{ key: 'notes', label: 'הערות ויומן שיחות', type: 'textarea' }
		]
	},
	{
		id: 'suppliers',
		icon: '🚚',
		label: 'ספקים',
		one: 'ספק',
		hint: 'ממי אתם קונים, באילו תנאים ואיך משיגים אותו',
		title: 'name',
		fields: [
			{ key: 'name', label: 'שם הספק', type: 'text', required: true },
			{ key: 'phone', label: 'טלפון', type: 'tel' },
			{ key: 'contact', label: 'איש קשר', type: 'text' },
			{ key: 'category', label: 'מה הוא מספק', type: 'text' },
			{
				key: 'terms',
				label: 'תנאי תשלום',
				type: 'text',
				suggest: ['מזומן', 'שוטף', 'שוטף+30', 'שוטף+60', 'מקדמה']
			},
			{
				key: 'bank',
				label: 'פרטים להעברה',
				type: 'text',
				hint: 'בנק, סניף וחשבון של הספק. רק אתם רואים את זה'
			},
			{ key: 'email', label: 'אימייל', type: 'email' },
			{ key: 'website', label: 'אתר / קטלוג', type: 'url' },
			{ key: 'notes', label: 'הערות', type: 'textarea' }
		]
	},
	{
		id: 'tasks',
		icon: '✅',
		label: 'משימות ופגישות',
		one: 'משימה',
		hint: 'מה צריך לעשות ומתי, כולל פגישות ותורים',
		title: 'title',
		fields: [
			{ key: 'title', label: 'מה לעשות', type: 'text', required: true },
			{ key: 'due', label: 'תאריך', type: 'date' },
			{ key: 'time', label: 'שעה', type: 'time' },
			{ key: 'priority', label: 'עדיפות', type: 'select', options: ['רגילה', 'דחופה', 'נמוכה'] },
			{ key: 'party', label: 'קשור ל', type: 'text', hint: 'שם לקוח או ספק' },
			{ key: 'done', label: 'מצב', type: 'select', options: ['פתוחה', 'בוצעה'] },
			{ key: 'notes', label: 'הערות', type: 'textarea' }
		]
	},
	{
		id: 'money',
		icon: '💰',
		label: 'הכנסות והוצאות',
		one: 'תנועה',
		hint: 'כמה נכנס, כמה יצא, ומי עוד לא שילם. מעקב אישי, לא הנהלת חשבונות',
		title: 'title',
		fields: [
			{ key: 'title', label: 'על מה', type: 'text', required: true },
			{ key: 'amount', label: 'סכום ₪', type: 'number', required: true },
			{ key: 'kind', label: 'סוג', type: 'select', options: ['הכנסה', 'הוצאה'] },
			{ key: 'date', label: 'תאריך', type: 'date' },
			{ key: 'status', label: 'שולם?', type: 'select', options: ['שולם', 'טרם שולם'] },
			{ key: 'due', label: 'לתשלום עד', type: 'date', hint: 'רלוונטי כשעוד לא שולם' },
			{ key: 'party', label: 'לקוח / ספק', type: 'text' },
			{
				key: 'category',
				label: 'קטגוריה',
				type: 'text',
				suggest: ['מכירה', 'שירות', 'חומרים', 'שכירות', 'רכב', 'פרסום', 'תקשורת', 'שכר', 'מיסים']
			},
			{ key: 'method', label: 'אמצעי תשלום', type: 'select', options: PAY_METHODS },
			{ key: 'notes', label: 'הערות', type: 'textarea' }
		]
	},
	{
		id: 'products',
		icon: '📦',
		label: 'מוצרים ומלאי',
		one: 'מוצר או שירות',
		hint: 'המחירון שלכם. ממנו ממלאים הצעות מחיר, ומי שעוקב אחרי מלאי מקבל התראה כשהוא נגמר',
		title: 'name',
		fields: [
			{ key: 'name', label: 'שם', type: 'text', required: true },
			{ key: 'price', label: 'מחיר ללקוח ₪', type: 'number' },
			{ key: 'cost', label: 'עלות לכם ₪', type: 'number' },
			{ key: 'stock', label: 'כמות במלאי', type: 'number', hint: 'השאירו ריק אם זה שירות' },
			{ key: 'minStock', label: 'להתריע מתחת ל', type: 'number' },
			{ key: 'supplier', label: 'ספק', type: 'text' },
			{ key: 'notes', label: 'תיאור', type: 'textarea' }
		]
	},
	{
		id: 'quotes',
		icon: '🧾',
		label: 'הצעות מחיר',
		one: 'הצעת מחיר',
		hint: 'בונים הצעה מהמחירון ושולחים בוואטסאפ. זו לא חשבונית מס',
		title: 'client',
		fields: [
			{ key: 'client', label: 'שם הלקוח', type: 'text', required: true },
			{ key: 'phone', label: 'טלפון', type: 'tel' },
			{ key: 'date', label: 'תאריך', type: 'date' },
			{ key: 'validDays', label: 'תוקף (ימים)', type: 'number' },
			{ key: 'status', label: 'מצב', type: 'select', options: QUOTE_STATUS },
			{ key: 'notes', label: 'תנאים והערות', type: 'textarea' }
		]
	}
];

export const COLLECTIONS = MODULES.map((m) => m.id);
export const MAX_PER_COLLECTION = 1000;
export const MAX_LINES = 30;
const MAX_TEXT = 200;
const MAX_LONG = 2000;

/** @param {string} id */
export const moduleById = (id) => MODULES.find((m) => m.id === id);

/** "1,200 ₪" → 1200; ריק או לא מספר → '' @param {unknown} v */
export function toNumber(v) {
	const s = String(v ?? '').replace(/[^\d.-]/g, '');
	if (!s) return '';
	const n = Number(s);
	return Number.isFinite(n) ? Math.round(n * 100) / 100 : '';
}

/** @param {unknown} v @param {Field} f */
function cleanValue(v, f) {
	if (f.type === 'number') return toNumber(v);
	const s = String(v ?? '').trim();
	if (f.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
	if (f.type === 'time') return /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : '';
	if (f.type === 'select') return f.options?.includes(s) ? s : (f.options?.[0] ?? '');
	return s.slice(0, f.type === 'textarea' ? MAX_LONG : MAX_TEXT);
}

/**
 * רשומה נקייה לפי הסכמה. שדות לא מוכרים נזרקים.
 * @param {string} collection @param {any} raw
 * @returns {any|null} null = אין מזהה או חסר שדה חובה
 */
export function cleanRecord(collection, raw) {
	const mod = moduleById(collection);
	const id = String(raw?.id ?? '').slice(0, 40);
	if (!mod || !id) return null;
	/** @type {any} */
	const out = {
		id,
		createdAt: Number(raw.createdAt) || Date.now(),
		updatedAt: Number(raw.updatedAt) || Date.now()
	};
	for (const f of mod.fields) {
		const v = cleanValue(raw[f.key], f);
		if (f.required && v === '') return null;
		out[f.key] = v;
	}
	if (collection === 'quotes') {
		out.lines = (Array.isArray(raw.lines) ? raw.lines : [])
			.slice(0, MAX_LINES)
			.map((/** @type {any} */ l) => ({
				desc: String(l?.desc ?? '')
					.trim()
					.slice(0, MAX_TEXT),
				qty: toNumber(l?.qty),
				price: toNumber(l?.price)
			}))
			.filter((/** @type {any} */ l) => l.desc || l.price !== '');
	}
	return out;
}

/** @param {any} quote */
export const quoteTotal = (quote) =>
	(quote?.lines ?? []).reduce(
		(/** @type {number} */ s, /** @type {any} */ l) =>
			s + (Number(l.qty) || 1) * (Number(l.price) || 0),
		0
	);

/** היום בשעון ישראל, YYYY-MM-DD. */
export const todayIL = (ts = Date.now()) =>
	new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jerusalem',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(new Date(ts));
