// ============================================================
// viewAsAuth.js — מי רשאי/ת "להתחבר כ…" ואת מי, והזהות שנבנית בשם האדם הנבחר (ראו viewAs.js).
//
// ההרשאה נבדקת בכל בקשה מול הזהות האמיתית, כפי ש-hooks.server.js אימת אותה עכשיו מול Strapi
// (/users/me עם ה-JWT של המנהל/ת). העוגייה לבדה לא נותנת כלום:
//   סופר-אדמין (או בעל האתר) — כל אדם חוץ מעצמו/ה;
//   מנהל/ת האינדקס (idx_admin) — כל אדם שאינו סופר-אדמין ואינו בעל האתר.
// ============================================================

import { OWNER_EMAIL, displayName, getUserRaw } from './strapi.js';
import { getSiteProfile } from './profileStore';
import { avatarSrc } from './userAvatar.js';

/** @typedef {'super_admin' | 'idx_admin'} ViewAsRole */
/** @typedef {NonNullable<App.Locals['user']>} LocalUser */

/** @param {string | null | undefined} email */
const isOwner = (email) => String(email ?? '').trim().toLowerCase() === OWNER_EMAIL;

/**
 * התפקיד האמיתי של מי שמחובר/ת, אם הוא מתיר "התחבר כ…"
 * @param {LocalUser | null | undefined} real
 * @returns {ViewAsRole | null}
 */
export function viewAsRoleOf(real) {
	if (!real?.id) return null;
	if (isOwner(real.email) || real.app_role === 'super_admin') return 'super_admin';
	return real.app_role === 'idx_admin' ? 'idx_admin' : null;
}

/**
 * האם המחובר/ת (בתפקיד role) רשאי/ת לצפות בשם target (רשומת Strapi גולמית)
 * @param {ViewAsRole} role @param {LocalUser} real @param {any} target
 */
export function mayViewAs(role, real, target) {
	if (!target?.id || String(target.id) === String(real.id)) return false;
	if (role === 'super_admin') return true;
	return target.app_role !== 'super_admin' && !isOwner(target.email);
}

/**
 * האדם שבשמו צופים בבקשה הזאת, אחרי אימות.
 * 'denied' = אין הרשאה / לא נמצא (העוגייה נמחקת); 'unavailable' = Strapi לא ענה (העוגייה נשארת).
 * @param {LocalUser | null} real @param {string} id
 * @returns {Promise<{ target: any } | { denied: true } | { unavailable: true }>}
 */
export async function resolveViewAsTarget(real, id) {
	const role = viewAsRoleOf(real);
	if (!role || !real) return { denied: true };
	let target;
	try {
		target = await getUserRaw(id);
	} catch {
		return { unavailable: true };
	}
	return target && !target.blocked && mayViewAs(role, real, target) ? { target } : { denied: true };
}

/**
 * הזהות כפי ש-hooks.server.js היה בונה אותה אילו האדם עצמו התחבר (בלי ה-JWT האישי שלו)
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

/** שם להצגה בפס הצפייה ובהודעת "לקריאה בלבד" @param {any} u */
export const viewAsName = (u) => displayName(u) || 'משתמש/ת';
