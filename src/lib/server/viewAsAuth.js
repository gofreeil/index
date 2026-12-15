// ============================================================
// viewAsAuth.js — מי רשאי/ת "לצפות כ…", והזהות של "גולש מחובר" (ראו viewAs.js).
//
// ההרשאה נבדקת בכל בקשה מול הזהות האמיתית, כפי ש-hooks.server.js אימת אותה עכשיו מול Strapi
// (/users/me עם ה-JWT של המנהל/ת). העוגייה לבדה לא נותנת כלום: רק מנהלי האינדקס (idx_admin),
// סופר-אדמין ובעל האתר — כלומר isPrivileged.
//
// "גולש מחובר" = חשבון אמיתי משותף לכל הרשת ב-Strapi: viewas-member@gofreeil.com ("גולש לדוגמה"),
// בלי תפקידים ובלי תוכן. מוצאים אותו לפי האימייל בטוקן השרת (לא לפי id קבוע), ושומרים במטמון.
// האינדקס לא קורא מ-Strapi בשם המשתמש (בלי JWT אישי), ולכן אין צורך להנפיק לו טוקן.
// ============================================================

import { displayName, findUserByEmail, isPrivileged } from './strapi.js';
import { getSiteProfile } from './profileStore';
import { avatarSrc } from './userAvatar.js';

/** @typedef {NonNullable<App.Locals['user']>} LocalUser */

export const MEMBER_EMAIL = 'viewas-member@gofreeil.com';
const MEMBER_TTL_MS = 10 * 60 * 1000;

/** האם הזהות האמיתית רשאית לצפות כגולש מחובר / כאורח @param {LocalUser | null | undefined} real */
export const mayViewAs = (real) => !!real?.id && isPrivileged(real);

/** @type {{ user: any, until: number } | null} */
let memberCache = null;

/**
 * החשבון המשותף "גולש לדוגמה".
 * 'missing' = לא נמצא / חסום (מצב "גולש מחובר" לא זמין); 'unavailable' = Strapi לא ענה.
 * @returns {Promise<{ user: any } | { missing: true } | { unavailable: true }>}
 */
export async function memberAccount() {
	if (memberCache && memberCache.until > Date.now()) return { user: memberCache.user };
	let u;
	try {
		u = await findUserByEmail(MEMBER_EMAIL);
	} catch {
		return { unavailable: true };
	}
	if (!u || u.blocked) {
		memberCache = null;
		console.warn('[view-as] member account not found or blocked');
		return { missing: true };
	}
	memberCache = { user: u, until: Date.now() + MEMBER_TTL_MS };
	return { user: u };
}

/** הודעה למנהל/ת כשהחשבון המשותף לא נמצא */
export const MEMBER_MISSING =
	'החשבון המשותף "גולש לדוגמה" (viewas-member@gofreeil.com) לא נמצא במאגר המשותף או שהוא חסום, ולכן אי אפשר לצפות כגולש מחובר. אפשר לצפות כאורח, ולבקש ממפתח/ת האתר לשחזר את החשבון.';

/**
 * הזהות כפי ש-hooks.server.js בונה אותה כשהחשבון עצמו מתחבר (אותם שדות, אותה עדיפות לשם)
 * @param {any} u רשומת Strapi גולמית
 * @returns {Promise<LocalUser>}
 */
export async function identityFor(u) {
	const local = await getSiteProfile(u.id).catch(() => null);
	return {
		id: String(u.id),
		name: local?.name || displayName(u),
		email: u.email,
		app_role: u.app_role || null,
		avatar: avatarSrc(u.avatar_url)
	};
}
