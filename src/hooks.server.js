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

	// "הכנס כאורח" (תפריט הפרופיל): בלי זיהוי ובלי לגעת בעוגיות
	const guest = event.cookies.get('view_as_user') === 'guest' && !/^\/(auth|api\/auth|logout|login)(\/|$)/.test(event.url.pathname);
	if (guest || PUBLIC_IMAGE_PATH.test(event.url.pathname)) {
		event.locals.user = null;
		return resolve(event);
	}

	event.locals.user = null;
	const mark = event.cookies.get(SHARED_MARK_COOKIE);
	const lostShared = !!event.cookies.get(SESSION_COOKIE) && !event.cookies.get(SHARED_SSO_COOKIE) && !!mark;
	// מנתקים רק כשמישהו לחץ "התנתקות" באתר אחר ברשת; עוגייה שנעלמה סתם לא מנתקת
	if (lostShared && signedOutSince(event.cookies, mark)) {
		const id = rememberedId(event.cookies);
		clearSession(event.cookies);
		await logAuth('signed-out-elsewhere', id, event);
		return resolve(event);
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
	return resolve(event);
}
