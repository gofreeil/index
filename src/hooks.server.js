import { verifyStrapiJwt, displayName } from '$lib/server/strapi';
import { rememberUser, recallUser, rememberedId, forgetUser } from '$lib/server/rememberedUser.js';
import { signedOutSince } from '$lib/server/signedOut.js';
import { logAuth } from '$lib/server/authLog.js';
import { getSiteProfile } from '$lib/server/profileStore';
import {
	SESSION_COOKIE,
	SHARED_SSO_COOKIE,
	SHARED_MARK_COOKIE,
	setSession,
	setSessionCookie,
	setSharedSession,
	clearSession
} from '$lib/server/session';
import { avatarSrc } from '$lib/server/userAvatar.js';
import { json } from '@sveltejs/kit';
import { LEGACY_VIEW_COOKIES, VIEW_AS_COOKIE, parseViewAs, setViewAs } from '$lib/server/viewAs.js';
import { identityFor, resolveViewAsTarget, viewAsName } from '$lib/server/viewAsAuth.js';

// נתיב תמונות הפרסומות — ציבורי לחלוטין ולא תלוי-משתמש. חייב לעקוף את
// שרשרת הזיהוי: כל נגיעה בסשן עלולה לצרף Set-Cookie לתשובה, ו-Vercel
// לעולם לא שומר בקאש הקצה תשובה שנושאת עוגייה. בלי העקיפה ה-CDN מחזיר
// MISS בכל בקשה, התמונה יוצאת מה-origin מחדש בכל פעם, וכל התועלת של
// ה-cache-control הארוך ב-/api/ad-image הולכת לאיבוד (נמדד באתר הקהילה).
// בונוס: חוסך גם את ה-round-trip ל-Strapi (/users/me) על כל תמונה.
const PUBLIC_IMAGE_PATH = /^\/api\/ad-image\/[^/]+\/[^/]+$/;

// נתיבי סריקה של בוטים (וורדפרס/PHP/קבצי סודות) — לאתר הזה אין אף אחד מהם. בלי הקיצור כל
// ניסיון כזה מרנדר את דף ה-404 המלא (כולל ה-layout) ועולה זמן CPU; עונים בשורה אחת, ו-s-maxage
// נותן ל-CDN של Vercel לזכור את התשובה כך שחזרה על אותו נתיב לא מגיעה לפונקציה.
const JUNK_PATH =
	/\.(?:php\d*|aspx?|jsp|cgi)$|^\/(?:wp-[^/]*|wordpress|phpmyadmin|cgi-bin|\.env[^/]*|\.git|\.aws|\.ssh)(?:\/|$)/i;

// מאכלס את event.locals.user מתוך ה-JWT ב-cookie (idx-auth, או gofreeil-auth המשותף).
// הזהות מאומתת מול Strapi (/users/me) — לא נסמכים על תוכן ה-cookie בלבד.
// אחר כך "התחבר כ…" (viewAsHandle) מחליף אותה בזהות של האדם שנבחר, או באורח.
export async function handle({ event, resolve }) {
	if (event.request.method === 'GET' && JUNK_PATH.test(event.url.pathname)) {
		return new Response('Not found', {
			status: 404,
			headers: {
				'content-type': 'text/plain; charset=utf-8',
				'cache-control': 'public, s-maxage=86400'
			}
		});
	}

	if (PUBLIC_IMAGE_PATH.test(event.url.pathname)) {
		event.locals.user = null;
		return resolve(event);
	}

	const fresh = await identify(event);
	return viewAsHandle(event, resolve, fresh);
}

/**
 * הזהות האמיתית של הבקשה → event.locals.user.
 * @param {import('@sveltejs/kit').RequestEvent} event
 * @returns {Promise<boolean>} true = הזהות אומתה עכשיו מול Strapi (ולא נשלפה מהזיכרון בתקלה)
 */
async function identify(event) {
	event.locals.user = null;
	const mark = event.cookies.get(SHARED_MARK_COOKIE);
	const lostShared = !!event.cookies.get(SESSION_COOKIE) && !event.cookies.get(SHARED_SSO_COOKIE) && !!mark;
	// מנתקים רק כשמישהו לחץ "התנתקות" באתר אחר ברשת; עוגייה שנעלמה סתם לא מנתקת
	if (lostShared && signedOutSince(event.cookies, mark)) {
		const id = rememberedId(event.cookies);
		clearSession(event.cookies);
		await logAuth('signed-out-elsewhere', id, event);
		return false;
	}
	const ownJwt = event.cookies.get(SESSION_COOKIE);
	const sharedJwt = event.cookies.get(SHARED_SSO_COOKIE);
	let jwt = ownJwt || sharedJwt;
	// היה כאן משתמש מאומת, ועכשיו אין אף עוגיית התחברות (נוקו/פגו בדפדפן)
	if (!jwt && rememberedId(event.cookies)) {
		const id = rememberedId(event.cookies);
		forgetUser(event.cookies);
		await logAuth('session-cookies-missing', id, event);
	}
	let fresh = false;
	if (jwt) {
		let r = await verifyStrapiJwt(jwt);
		// עוגיית האינדקס מתה (Strapi דחה אותה) אבל העוגייה המשותפת שונה — ורועננה
		// באתר אחר ברשת. בלי הבדיקה הזו המשתמש "נותק" ונשאר עם מסך התחברות שמציע
		// "המשך כ-…", למרות שהזהות שלו חיה. עוברים אליה ומחדשים גם את עוגיית האינדקס.
		if ('invalid' in r && ownJwt && sharedJwt && sharedJwt !== ownJwt) {
			const shared = await verifyStrapiJwt(sharedJwt);
			if ('me' in shared) {
				jwt = sharedJwt;
				r = shared;
				setSession(event.cookies, sharedJwt, event.url);
			}
		}
		const me = 'me' in r ? r.me : null;
		if ('invalid' in r && rememberedId(event.cookies)) {
			const id = rememberedId(event.cookies);
			forgetUser(event.cookies); // כדי לרשום פעם אחת ולא בכל בקשה
			await logAuth('token-rejected', id, event);
		}
		if ('transient' in r) {
			// Strapi לא ענה — לא מנתקים משתמש מחובר; הזהות האחרונה שאומתה
			event.locals.user = recallUser(event.cookies, jwt);
		} else if (me?.email) {
			fresh = true;
			// שם התצוגה: הדריסה המקומית ("רק באתר הזה") קודמת לשם המשותף של
			// הרשת. נשענת על המטמון של configStore — לא סבב Strapi נוסף.
			const local = await getSiteProfile(me.id).catch(() => null);
			event.locals.user = {
				id: String(me.id),
				name: local?.name || displayName(me),
				email: me.email,
				app_role: me.app_role || null,
				// תמונת הפרופיל לאווטאר בהדר ('' = אין → האות הראשונה)
				avatar: avatarSrc(me.avatar_url)
			};
			// דפדפן שמזוהה לראשונה (התחברות חדשה, או שהעוגיות נמחקו): רושמים איזה
			// חשבון ואיזה דפדפן, כדי לדעת למה מישהו נדרש להתחבר שוב או לא רואה ניהול
			if (!rememberedId(event.cookies)) await logAuth('new-browser', String(me.id), event);
			rememberUser(event.cookies, jwt, event.locals.user);
			// מחובר רק כאן (עוגיית האינדקס, מלפני שההתחברות כתבה גם את המשותפת)?
			// משתפים עם שאר הרשת עכשיו — בלי שיתבקש להתחבר שוב באף אתר.
			// בכל טעינת דף מאריכים את העוגיות: אתרים אחרים כותבים את המשותפת ל-90 יום,
			// וכשהיא פגה והסימון (שנה) נשאר — זה נראה כמו התנתקות והמשתמש נזרק.
			const shared = event.cookies.get(SHARED_SSO_COOKIE);
			const isPage =
				event.request.method === 'GET' &&
				(event.request.headers.get('accept') ?? '').includes('text/html');
			// גם מי שזוהה רק דרך העוגייה המשותפת (כניסה דרך הקהילה) מקבל עוגייה של
			// האינדקס — אחרת מחיקת המשותפת באתר כלשהו ניתקה אותו כאן
			if (isPage) setSessionCookie(event.cookies, jwt);
			if (lostShared) await logAuth('shared-cookie-restored', String(me.id), event);
			if (!shared) setSharedSession(event.cookies, jwt, event.url);
			else if (isPage) setSharedSession(event.cookies, shared, event.url);
		}
	}
	return fresh;
}

/** בקשות שמותרות גם בצפייה בשם אדם אחר: החלפה/חזרה, התחברות והתנתקות (/api/auth/logout) */
const VIEW_AS_OPEN_PATH = /^\/(?:api\/view-as|api\/auth|auth)(?:\/|$)/;
/** נתיבי ההתחברות — כניסה אליהם מבטלת את מצב האורח */
const LOGIN_PATH = /^\/(?:api\/)?auth(?:\/|$)/;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * תשובה לבקשת שינוי בזמן צפייה: הסבר ברור, בפורמט שהמסך ששלח אותה יודע להציג
 * @param {Request} request @param {string} name
 */
function readOnlyResponse(request, name) {
	const message = `👁️ זו צפייה בשם ${name}, לקריאה בלבד: שום שינוי לא נשמר ושום דבר לא נשלח בשמו/ה. כדי לפעול — "חזרה" בפס שבפינת המסך.`;
	// form action של SvelteKit (use:enhance) — failure, כדי שהטופס יציג את ההודעה
	if (request.headers.get('x-sveltekit-action') === 'true') {
		return json({ type: 'failure', status: 403, data: JSON.stringify([{ error: 1, message: 1 }, message]) });
	}
	const accept = request.headers.get('accept') ?? '';
	if (accept.includes('text/html') && !accept.includes('application/json')) {
		const safe = message.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
		return new Response(
			`<!doctype html><meta charset="utf-8"><body dir="rtl" style="font-family:sans-serif;padding:2em"><p>${safe}</p><p><a href="javascript:history.back()">← חזרה</a></p>`,
			{ status: 403, headers: { 'content-type': 'text/html; charset=utf-8' } }
		);
	}
	return json({ success: false, ok: false, error: message, message }, { status: 403 });
}

/**
 * "התחבר כ…" (lib/server/viewAs.js): מחליפים את הזהות עצמה, ולכן כל דף ו-API רואים את האדם הנבחר
 * בדיוק כמו שהוא/היא — בלי קוד מיוחד בדפים. אורח = אין זהות. בשם אדם אחר — קריאה בלבד: בקשות
 * שינוי נעצרות כאן. העוגייה לבדה לא נותנת כלום: ההרשאה נבדקת בכל בקשה מול הזהות האמיתית, שאומתה
 * הרגע מול Strapi (viewAsAuth.js). הזהות של האדם נטענת לפי מזהה בטוקן השרת — בלי ה-JWT של
 * המנהל/ת ובלי שלו/ה.
 * @param {import('@sveltejs/kit').RequestEvent} event
 * @param {(event: import('@sveltejs/kit').RequestEvent) => Response | Promise<Response>} resolve
 * @param {boolean} fresh
 */
async function viewAsHandle(event, resolve, fresh) {
	const { cookies } = event;
	for (const old of LEGACY_VIEW_COOKIES) if (cookies.get(old) !== undefined) cookies.delete(old, { path: '/' });
	const choice = parseViewAs(cookies.get(VIEW_AS_COOKIE));
	if (!choice) return resolve(event);

	const real = event.locals.user;
	event.locals.realUser = real;
	const path = event.url.pathname;

	if (choice.guest) {
		if (LOGIN_PATH.test(path)) {
			setViewAs(cookies, null);
			return resolve(event);
		}
		event.locals.user = null;
		event.locals.viewAs = { guest: true, id: '', name: '' };
		return resolve(event);
	}

	const found = fresh && real ? await resolveViewAsTarget(real, choice.id) : real ? { unavailable: true } : { denied: true };
	if ('denied' in found) {
		setViewAs(cookies, null);
		return resolve(event);
	}
	if ('unavailable' in found) {
		// Strapi לא ענה: לא חוזרים לחשבון של המנהל/ת וגם לא מנחשים — בבקשה הזאת בלי זהות, וקריאה בלבד
		event.locals.user = null;
		event.locals.viewAs = { guest: false, id: choice.id, name: 'משתמש/ת' };
		if (!READ_METHODS.has(event.request.method) && !VIEW_AS_OPEN_PATH.test(path)) {
			return readOnlyResponse(event.request, 'משתמש/ת אחר/ת');
		}
		return resolve(event);
	}

	const identity = await identityFor(found.target);
	const name = identity.name || viewAsName(found.target);
	event.locals.viewAs = { guest: false, id: identity.id, name };
	if (!READ_METHODS.has(event.request.method) && !VIEW_AS_OPEN_PATH.test(path)) {
		console.info(`[view-as] read-only: blocked ${event.request.method} ${path}`);
		return readOnlyResponse(event.request, name);
	}
	event.locals.user = identity;
	return resolve(event);
}
