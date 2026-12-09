// ============================================================
// certificates.js — תעודות העסק (רישיון, תעודת כשרות, הסמכה…)
//
// נשמרות ב-extra_fields.certificates כרשימת {id, url} ולא כעמודת מדיה:
// לאוסף idx-business אין עמודה כזו, ו-Strapi מתעלם בשקט ממפתח לא מוכר
// (אותו דפוס של הסניפים והתגיות). הקובץ עצמו עולה ל-Strapi כמו כל תמונה.
// מוצגות בכרטיסייה במגירה נפרדת, לא בתוך הגלריה.
// ============================================================

export const MAX_CERTIFICATES = 6;

/**
 * @param {unknown} raw ערך גולמי מ-extra_fields.certificates
 * @returns {{id: number, url: string}[]}
 */
export function parseCertificates(raw) {
	if (!Array.isArray(raw)) return [];
	/** @type {{id: number, url: string}[]} */
	const out = [];
	for (const c of raw) {
		const id = Number(/** @type {any} */ (c)?.id);
		const url = String(/** @type {any} */ (c)?.url ?? '').trim();
		if (Number.isFinite(id) && url) out.push({ id, url });
		if (out.length >= MAX_CERTIFICATES) break;
	}
	return out;
}
