// ============================================================
// authLog.js — למה משתמש מחובר איבד (או כמעט איבד) את ההתחברות.
// נכתב רק ברגע האירוע, לא בכל בקשה. 100 האחרונים נשמרים בהגדרות (auth_log),
// כי הלוג של Vercel נמחק מהר. בלי אימייל ובלי טוקנים — רק מזהה משתמש.
// ============================================================

import { getConfigValue, setConfigValue } from './configStore.js';

const KEY = 'auth_log';

/**
 * @param {'signed-out-elsewhere'|'shared-cookie-restored'|'token-rejected'|'session-cookies-missing'|'new-browser'} reason
 * @param {string | null} userId
 * @param {import('@sveltejs/kit').RequestEvent} event
 */
export async function logAuth(reason, userId, event) {
	const entry = {
		at: new Date().toISOString(),
		reason,
		userId,
		path: event.url.pathname,
		ua: (event.request.headers.get('user-agent') ?? '').slice(0, 200)
	};
	console.warn('[auth-log]', JSON.stringify(entry));
	try {
		const prev = await getConfigValue(KEY);
		await setConfigValue(KEY, [entry, ...(Array.isArray(prev) ? prev : [])].slice(0, 100));
	} catch {
		/* הרישום לעולם לא מפיל בקשה */
	}
}
