// ============================================================
// viewAsPeople.js — את מי אפשר לבחור ב"התחבר כ…" (הפס הצף ViewAsUser.svelte → /api/view-as).
// שתי רשימות: מנהלי האינדקס, וחיפוש משתמש/ת (שם, אימייל או טלפון). בלי חיפוש — בעלי עסקים
// (מי שיש לו כרטיסייה באתר). הרשאת הצפייה עצמה נבדקת ב-viewAsAuth.js בכל בקשה.
// ============================================================

import { OWNER_EMAIL, listBusinessesForMatch, listUsersForPicker } from './strapi.js';

/** @typedef {{ id: string, name: string, sub: string }} ViewAsPerson */
/** @typedef {Awaited<ReturnType<typeof listUsersForPicker>>[number]} PickerUser */

const ROLE_LABEL = /** @type {Record<string, string>} */ ({
	super_admin: 'סופר אדמין',
	idx_admin: 'מנהל/ת האינדקס'
});

/** @param {ViewAsPerson} a @param {ViewAsPerson} b */
const byName = (a, b) => a.name.localeCompare(b.name, 'he');
/** @param {string} s */
const digits = (s) => String(s ?? '').replace(/\D/g, '').replace(/^972/, '0');

/** @param {PickerUser} u @param {string} [sub] @returns {ViewAsPerson} */
const person = (u, sub = '') => ({ id: u.id, name: u.name || 'משתמש/ת', sub: sub || u.email || '' });

/**
 * מנהלי האתר (סופר-אדמין ומנהלי האינדקס)
 * @param {(u: PickerUser) => boolean} allow רק מי שמותר לצפות בשמו
 * @returns {Promise<ViewAsPerson[]>}
 */
export async function listAdmins(allow) {
	const users = await listUsersForPicker();
	return users
		.filter((u) => !u.blocked && allow(u) && (u.app_role in ROLE_LABEL || u.email.trim().toLowerCase() === OWNER_EMAIL))
		.map((u) => person(u, ROLE_LABEL[u.app_role] ?? 'בעל/ת האתר'))
		.sort(byName);
}

/**
 * חיפוש לפי שם, אימייל או טלפון. בלי חיפוש (פחות מ-2 תווים) — בעלי העסקים באתר,
 * הדרך המהירה לראות את האתר כמו בעל/ת עסק רגיל/ה.
 * @param {string} q @param {(u: PickerUser) => boolean} allow רק מי שמותר לצפות בשמו @param {number} [limit]
 * @returns {Promise<ViewAsPerson[]>}
 */
export async function searchPeople(q, allow, limit = 20) {
	const [users, businesses] = await Promise.all([listUsersForPicker(), listBusinessesForMatch().catch(() => [])]);
	/** @type {Map<string, string>} */
	const bizOf = new Map();
	for (const b of businesses) {
		const owner = String(b?.user_id || b?.user?.id || '');
		if (owner && !bizOf.has(owner)) bizOf.set(owner, String(b?.name ?? '').trim());
	}
	/** @param {PickerUser} u */
	const withBiz = (u) => (bizOf.has(u.id) ? person(u, `🏪 ${bizOf.get(u.id) || 'בעל/ת עסק'}`) : person(u));

	const term = q.trim().toLowerCase();
	if (term.length < 2) {
		return users.filter((u) => !u.blocked && allow(u) && bizOf.has(u.id)).slice(0, limit).map(withBiz);
	}
	const d = digits(term);
	/** @param {PickerUser} u */
	const hit = (u) =>
		[u.name, u.email, bizOf.get(u.id)].some((s) => (s ?? '').toLowerCase().includes(term)) ||
		(d.length >= 4 && digits(u.phone).includes(d));
	return users.filter((u) => !u.blocked && allow(u) && hit(u)).slice(0, limit).map(withBiz);
}
