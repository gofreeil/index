// ============================================================
// viewAs — "התחבר כ…" למנהלים: רואים את האתר *בדיוק* כמו אדם אחר.
//
// אין כאן מסכות ואין קוד מיוחד בדפים. hooks.server.js מחליף את הזהות עצמה
// (event.locals.user):
//   'guest'  — אין זהות בכלל (כמו מבקר שלא התחבר)
//   'u:<id>' — הזהות היא של האדם הנבחר (שמו, האימייל, התפקיד והעסקים שלו),
//              כך שכל דף, כל API וכל בדיקת הרשאה רואים אותו ולא את המנהל/ת.
// הצפייה בשם אדם אחר לקריאה בלבד: כל בקשת שינוי נחסמת ב-hook עם הסבר,
// וכל כתיבה ל-Strapi באותה בקשה נעצרת בלקוחות Strapi (assertWritable, רשת ביטחון).
// הבחירה: הפס הצף ViewAsUser.svelte → /api/view-as; האימות: viewAsAuth.js.
// החוזה המשותף לכל אתרי הרשת: ~/.claude/patterns/view-as.md
// ============================================================

import { getRequestEvent } from '$app/server';

export const VIEW_AS_COOKIE = 'view_as';
/** עוגייה קריאה בדפדפן (לא httpOnly): צפייה פעילה — 'guest' או 'u' */
export const VIEW_AS_ON_COOKIE = 'view_as_on';
/** עוגיות הגרסה הקודמת (מסכת "משתמש רגיל") — נמחקות כשנראות */
export const LEGACY_VIEW_COOKIES = ['view_as_user'];
export const VIEW_AS_MAX_AGE = 60 * 60 * 12;

/** @typedef {{ guest: true } | { guest: false, id: string }} ViewAsChoice */

/**
 * ערך העוגייה → הבחירה (null = התצוגה האמיתית / ערך לא מוכר)
 * @param {string | undefined | null} value
 * @returns {ViewAsChoice | null}
 */
export function parseViewAs(value) {
	if (value === 'guest') return { guest: true };
	const id = value?.startsWith('u:') ? value.slice(2).trim() : '';
	return id ? { guest: false, id } : null;
}

/**
 * קובע/מוחק את שתי העוגיות יחד (null = חזרה לתצוגה האמיתית)
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {ViewAsChoice | null} choice
 * @param {boolean} [secure]
 */
export function setViewAs(cookies, choice, secure = true) {
	if (!choice) {
		cookies.delete(VIEW_AS_COOKIE, { path: '/' });
		cookies.delete(VIEW_AS_ON_COOKIE, { path: '/' });
		return;
	}
	const base = { path: '/', sameSite: /** @type {const} */ ('lax'), secure, maxAge: VIEW_AS_MAX_AGE };
	cookies.set(VIEW_AS_COOKIE, choice.guest ? 'guest' : `u:${choice.id}`, { ...base, httpOnly: true });
	cookies.set(VIEW_AS_ON_COOKIE, choice.guest ? 'guest' : 'u', { ...base, httpOnly: false });
}

/** האם הבקשה הנוכחית בצפייה בשם אדם אחר (לא אורח) — לקריאה בלבד */
export function isViewingAsOther() {
	try {
		const v = getRequestEvent().locals.viewAs;
		return !!v && !v.guest;
	} catch {
		return false; // מחוץ לבקשה (cron / build)
	}
}

export class ViewAsReadOnlyError extends Error {
	/** @param {string} method @param {string} path */
	constructor(method, path) {
		super(`[view-as] read-only: ${method} ${path} not sent`);
	}
}

/** נתיבי Strapi של התחברות/הרשמה — מותרים גם בצפייה, כמו נתיבי ההתחברות באתר */
const AUTH_API = /^\/api\/(?:auth|sso)\//;

/**
 * רשת הביטחון של לקוחות Strapi: בצפייה בשם אדם אחר שום כתיבה לא יוצאת.
 * @param {string | undefined} method @param {string} path
 */
export function assertWritable(method, path) {
	const m = String(method || 'GET').toUpperCase();
	if (m === 'GET' || m === 'HEAD' || AUTH_API.test(path) || !isViewingAsOther()) return;
	const p = path.split('?')[0];
	console.info(`[view-as] read-only: skipped ${m} ${p}`);
	throw new ViewAsReadOnlyError(m, p);
}
