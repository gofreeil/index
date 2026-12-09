// ממיר רשומת idx-business מ-Strapi לצורה שהפרונט צורך (מפתחות אנגלית נקיים).
// משמש גם את ה-shim של /api/businesses וגם את עמוד העסק.
// מקור אחד לדומיין המדיה — אותו דומיין מוצהר גם כמורשה בממטב התמונות
// (ראו mediaConfig.js ו-svelte.config.js), ופיצול ביניהם היה משתיק את המיטוב
import { MEDIA_BASE } from './mediaConfig.js';
import { parseBranches } from './branches.js';
import { parseExtraCategories } from './categories.js';
import { parseTags } from './tags.js';
import { parseExtraLinks } from './socialLinks.js';
import { parseFit, parseFitList, parseLogoShape, parseMainIndex } from './mediaFit.js';
import { tenureStartFrom } from './tenure.js';
import { parseCertificates } from './certificates.js';

/** @param {any} m מדיה בודדת של Strapi */
export function mediaUrl(m) {
	const url = m?.url || '';
	if (!url) return '';
	return url.startsWith('http') ? url : MEDIA_BASE + url;
}

/** תוויות סטטוס בעברית + צבעי pill — לפאנל הניהול. */
export const STATUS_HE = /** @type {Record<string, [string, string]>} */ ({
	pending: ['ממתין', 'bg-blue-900/40 text-blue-300 border-blue-500/30'],
	approved: ['מאושר', 'bg-green-900/40 text-green-300 border-green-500/30'],
	rejected: ['נדחה', 'bg-red-900/40 text-red-300 border-red-500/30'],
	frozen: ['מוקפא', 'bg-gray-800 text-gray-300 border-gray-600/40']
});

/** @param {any} b רשומת idx-business מ-Strapi (מבנה שטוח של Strapi 5) */
export function toBusiness(b) {
	const logo = mediaUrl(b.logo) || (b.logo_url ? String(b.logo_url).trim() : '');
	const banners = Array.isArray(b.banners)
		? b.banners.map(mediaUrl).filter(Boolean)
		: b.banners_urls
			? String(b.banners_urls)
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean)
			: [];
	// טיקטוק, X, לינקדאין וקישור "נוסף" — אין להם עמודה, והם יושבים באותה
	// עמודת json של הסניפים ואימייל הבעלים (ראו socialLinks.js). כאן הם
	// עולים לרמה העליונה, כדי שהפרונט יצרוך את כל הקישורים באותה צורה.
	const links = parseExtraLinks(b.extra_fields?.links);
	// התמונה הראשית שבחר בעל העסק — הבאנר של האריח, הפתיחה של הגלריה
	// ותמונת השיתוף. ברירת המחדל היא הראשונה שהועלתה (ראו mediaFit.js).
	const mainIndex = parseMainIndex(b.extra_fields?.media_fit?.main, banners.length);
	return {
		documentId: b.documentId,
		slug: b.slug || b.documentId,
		name: b.name || '',
		category: b.category || '',
		// תחומים נוספים מעבר לראשי — באותה עמודת json של הסניפים והתגיות
		// (ראו parseExtraCategories). העסק מוצג ומסונן גם תחתיהם.
		extra_categories: parseExtraCategories(b.extra_fields?.categories),
		subcategory: b.subcategory || '',
		// לסלוגן אין עמודה משלו, והוא יושב ב-extra_fields כמו הסניפים והקישורים
		// (ראו businessEdit.js). כאן הוא עולה לרמה העליונה.
		slogan: b.extra_fields?.slogan || '',
		description: b.description || '',
		unique_content: b.unique_content || '',
		contact_name: b.contact_name || '',
		phone: b.phone || '',
		website: b.website || '',
		whatsapp: b.whatsapp || '',
		facebook: b.facebook || '',
		instagram: b.instagram || '',
		youtube: b.youtube || '',
		tiktok: links.tiktok || '',
		x: links.x || '',
		linkedin: links.linkedin || '',
		extra: links.extra || '',
		// סרטון התדמית — שדה נפרד מערוץ היוטיוב (ראו socialLinks.js)
		video: links.video || '',
		address: b.address || '',
		city: b.city || '',
		neighborhood: b.neighborhood || '',
		sales_area: b.sales_area || '',
		// סניפים ומקומות שירות נוספים יושבים ב-extra_fields (אין להם עמודה
		// משלהם). רק הם נשלפים משם — שאר המפתחות באותה עמודה, ובראשם אימייל
		// הבעלים, לא נחשפים ללקוח.
		branches: parseBranches(b.extra_fields?.branches),
		// תגיות — באותה עמודת json (ראו tags.js). הן מזינות את החיפוש בדף
		// הבית ואת ההצעות הקרובות, ומוצגות גם בעמוד העסק.
		tags: parseTags(b.extra_fields?.tags),
		discount: b.discount || '',
		accepted_terms: !!b.accepted_terms,
		logo,
		banners,
		// תעודות (רישיון, כשרות, הסמכה) — מגירה נפרדת מהגלריה (ראו certificates.js)
		certificates: parseCertificates(b.extra_fields?.certificates).map((c) => mediaUrl(c)).filter(Boolean),
		main_index: mainIndex,
		banner: banners[mainIndex] || banners[0] || '',
		// מיקום וזום שנקבעו בעורך (extra_fields.media_fit). ברירת מחדל = מרכז,
		// ואז התצוגה לא נוגעת ב-CSS המקורי בכלל (ראו mediaFit.js)
		logo_fit: parseFit(b.extra_fields?.media_fit?.logo),
		banner_fits: parseFitList(b.extra_fields?.media_fit?.banners),
		// מסגרת הלוגו בכרטיסייה: ריבוע מעוגל (ברירת מחדל) או עיגול
		logo_shape: parseLogoShape(b.extra_fields?.media_fit?.logo_shape),
		lat: typeof b.lat === 'number' ? b.lat : null,
		lng: typeof b.lng === 'number' ? b.lng : null,
		rating: Number(b.rating_avg || 0),
		rating_count: Number(b.rating_count || 0),
		view_count: Number(b.view_count || 0),
		// כמה פעמים נלחץ "הצג מספר טלפון" — המדד הישיר ביותר לפניות,
		// מוצג לבעל הכרטיסייה באזור האישי ולאדמין ב-/admin/stats
		phone_reveal_count: Number(b.phone_reveal_count || 0),
		created_at: b.createdAt || '',
		// תחילת הוותק באתר (ראו tenure.js): מועד היצירה של הרשומה, ולכל מה
		// שכבר היה במאגר — היום שבו נפתחה המנייה, כי חותמת הייבוא זהה ב-90
		// כרטיסיות ואינה ותק. חותמת מפורשת ב-extra_fields.joined_at גוברת על
		// שתיהן, וכך אפשר להחזיר לעסק ותיק את תאריך ההגשה המקורי שלו בלי לגעת
		// בקוד (mergeExtra שומר מפתחות לא מוכרים בעריכה).
		joined_at: b.extra_fields?.joined_at || tenureStartFrom(b.createdAt)
	};
}

/**
 * צורה תואמת-לאחור עבור ה-importer של community (מפתחות עבריים verbatim + logoFromColumnJ).
 * ממזג את המפתחות הנקיים כדי שגם הפרונט של index יוכל לצרוך מאותו endpoint.
 * @param {any} b רשומת idx-business מ-Strapi
 */
export function toLegacyBusiness(b) {
	const clean = toBusiness(b);
	return {
		...clean,
		// מפתחות עבריים — חוזה עם community/my_new_project/src/lib/server/indexBusinesses.ts
		'שם העסק': clean.name,
		'שם איש קשר': clean.contact_name,
		טלפון: clean.phone,
		'מיקום המפעל / חנות / מחסן': clean.address,
		'תוכן ייחודי': clean.unique_content,
		'תיאור העסק': clean.description,
		קטגוריה: clean.category,
		'ההנחה הבלעדית': clean.discount,
		'אני מקבל על עצמי את תנאי הקהילה': clean.accepted_terms ? 'כן' : '',
		'אזור מכירה': clean.sales_area,
		'קישור לווצאפ': clean.whatsapp,
		'קישור לדף הפייסבוק': clean.facebook,
		'קישור לאתר שלך': clean.website,
		'קישור לאינסטגרם': clean.instagram,
		'חותמת זמן': clean.created_at,
		logoFromColumnJ: clean.logo
	};
}
