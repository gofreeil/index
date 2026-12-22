import { randomBytes } from 'crypto';
import { env } from '$env/dynamic/private';
import { assertWritable } from './viewAs.js';
import { isPossiblySameBusiness } from '$lib/businessDedupe.js';

// ─────────────────────────────────────────────────────────────
// קליינט server-only ל-Strapi המשותף (api.gofreeil.com).
// כל הכתיבות (טופס עסק, ביקורות, מונים) עוברות דרך כאן עם STRAPI_TOKEN —
// הטוקן לעולם לא מגיע לדפדפן. אוסף העסקים מבודד תחת prefix idx-.
//
// Auth (מאובטח): אין יותר סיסמה דטרמיניסטית מ-Google-ID. משתמש Google מקבל
// JWT אמיתי דרך /api/sso/issue-jwt (שרת-לשרת עם STRAPI_TOKEN); אם אינו קיים,
// נרשם עם סיסמה אקראית (randomBytes) שלא נשמרת ולא ניתנת לגזירה — וממשיך דרך
// issue-jwt. ה-JWT נשמר ב-cookie httpOnly, לא ב-localStorage.
// ─────────────────────────────────────────────────────────────

export const STRAPI_URL = (env.STRAPI_URL || 'https://api.gofreeil.com').replace(/\/$/, '');
const TOKEN = env.STRAPI_TOKEN || '';

/** @param {string} path @param {any} [init] */
async function api(path, init = {}) {
	// "התחבר כ…" (viewAs.js): בצפייה בשם אדם אחר שום כתיבה לא יוצאת
	assertWritable(init.method, path);
	const headers = /** @type {Record<string,string>} */ ({ ...(init.headers || {}) });
	const bearer = init.token ?? TOKEN;
	if (bearer) headers.Authorization = `Bearer ${bearer}`;
	if (init.body && !headers['Content-Type'] && !(init.body instanceof FormData)) {
		headers['Content-Type'] = 'application/json';
	}
	const res = await fetch(`${STRAPI_URL}${path}`, { ...init, headers });
	// עסק נוסף/נערך/אושר/נמחק, או שהדירוג שלו עודכן — דף הבית יציג את זה מיד (מונה צפיות לא נחשב)
	if (init.method && path.startsWith('/api/idx-businesses') && !path.endsWith('/view')) {
		approvedCache = null;
	}
	return res;
}

/** @param {string} path @param {any} [init] */
async function apiJson(path, init) {
	const res = await api(path, init);
	if (!res.ok) {
		const text = await res.text().catch(() => '');
		throw new Error(`strapi ${path} → ${res.status} ${text.slice(0, 300)}`);
	}
	return res.json();
}

// ── Auth (רשימת המשתמשים המאוחדת) ────────────────────────────

/** @param {string} identifier @param {string} password @returns {Promise<{jwt:string,user:any}>} */
export async function strapiLogin(identifier, password) {
	return apiJson('/api/auth/local', {
		method: 'POST',
		body: JSON.stringify({ identifier, password })
	});
}

/** @param {string} username @param {string} email @param {string} password @returns {Promise<{jwt:string,user:any}>} */
export async function strapiRegister(username, email, password) {
	return apiJson('/api/auth/local/register', {
		method: 'POST',
		body: JSON.stringify({ username, email, password })
	});
}

/**
 * שם תצוגה ידידותי. nickname קודם לכול — זה השדה שהמשתמש עורך בעצמו
 * (האזור האישי כאן, וגם הפרופיל של קהילה בשכונה), בעוד username הוא
 * מזהה ההתחברות ואינו ניתן לשינוי. username אוטומטי מספק OAuth
 * (google_/facebook_/github_ + ספרות) הוא מזהה פנימי של Strapi — לא
 * מציגים אותו גולמי; נופלים לחלק שלפני @ במייל.
 * @param {any} u אובייקט משתמש עם nickname/username/email
 * @returns {string}
 */
export function displayName(u) {
	const nickname = String(u?.nickname ?? '').trim();
	if (nickname) return nickname;
	const username = String(u?.username ?? '').trim();
	const email = String(u?.email ?? '');
	const isAutoUsername = /^google_\d+$|^facebook_\d+$|^github_\d+$/.test(username);
	if (username && !isAutoUsername) return username;
	return email.split('@')[0] || username || email;
}

/** אימות JWT → פרטי המשתמש, או null. @param {string} jwt */
export async function getStrapiMe(jwt) {
	if (!jwt) return null;
	try {
		const res = await api('/api/users/me', { token: jwt, signal: AbortSignal.timeout(6000) });
		if (!res.ok) return null;
		return await res.json();
	} catch {
		return null;
	}
}

/**
 * כמו getStrapiMe, אבל מבחין בין "הטוקן פסול" (401/403 — באמת מנותק) לבין
 * "Strapi לא ענה" (timeout, רשת, 5xx) — שבו אסור לנתק משתמש מחובר.
 * @param {string} jwt
 * @returns {Promise<{ me: any } | { invalid: true } | { transient: true }>}
 */
export async function verifyStrapiJwt(jwt) {
	if (!jwt) return { invalid: true };
	try {
		const res = await api('/api/users/me', { token: jwt, signal: AbortSignal.timeout(6000) });
		if (res.status === 401 || res.status === 403) return { invalid: true };
		if (!res.ok) return { transient: true };
		return { me: await res.json() };
	} catch {
		return { transient: true };
	}
}

/**
 * מנפיק JWT אמיתי למשתמש קיים לפי אימייל (שרת-לשרת).
 * status: 404 = אין משתמש כזה, 403 = חסום (או טוקן לא מתאים), 0 = אין STRAPI_TOKEN.
 * @param {string} email @returns {Promise<{jwt:string|null, status:number}>}
 */
async function issueSsoJwt(email) {
	if (!TOKEN) return { jwt: null, status: 0 };
	const res = await api('/api/sso/issue-jwt', {
		method: 'POST',
		body: JSON.stringify({ email })
	});
	if (!res.ok) return { jwt: null, status: res.status };
	const data = await res.json().catch(() => null);
	return { jwt: data?.jwt ?? null, status: res.status };
}

/**
 * חשבון "לא מאושר" של מי ש-Google אימת את האימייל שלו — מאשרים אותו.
 * ב-Strapi המשותף אישור-מייל דלוק, ולכן חשבון שנרשם דרך Google (הרשמה מקומית עם
 * סיסמה אקראית) נשאר confirmed=false, ו-users-permissions דוחה כל JWT שלו —
 * המשתמש נתקע בלי שום דרך לצאת מזה. Google כבר אימת שהאימייל שלו, אז מאשרים.
 * הגנה מהרשמה-מראש (מישהו נרשם עם אימייל של אחר ובחר סיסמה): מחליפים גם את
 * הסיסמה באקראית — אף אחד לגיטימי לא נכנס איתה, כי חשבון לא מאושר חסום בכניסה.
 * אותו דפוס כמו claimUnconfirmedAccount באתר הקהילה. חשבון מאושר לא נוגעים בו.
 * @param {string} emailLc @returns {Promise<boolean>} true אם אושר עכשיו
 */
async function claimUnconfirmedGoogleAccount(emailLc) {
	const res = await api(
		`/api/users?filters[email][$eqi]=${encodeURIComponent(emailLc)}` +
			'&fields[0]=email&fields[1]=confirmed&fields[2]=blocked'
	);
	if (!res.ok) throw new Error(`strapi /api/users (by email) → ${res.status}`);
	const arr = await res.json().catch(() => null);
	// התאמה מקומית בנוסף לפילטר — לעולם לא נוגעים במשתמש אחר
	const u = (Array.isArray(arr) ? arr : []).find(
		(x) => String(x?.email ?? '').trim().toLowerCase() === emailLc
	);
	if (!u?.id || u.confirmed !== false || u.blocked) return false;
	await apiJson(`/api/users/${encodeURIComponent(String(u.id))}`, {
		method: 'PUT',
		body: JSON.stringify({ password: randomBytes(32).toString('base64url'), confirmed: true })
	});
	console.warn(`[google-auth] confirmed unconfirmed account user=${u.id} (email verified by Google)`);
	return true;
}

/**
 * לוגין-או-provisioning למשתמש Google, מאובטח. מחזיר JWT אמיתי + פרטי המשתמש,
 * או { error } עם הסיבה — כדי שהמשתמש יקבל הסבר נכון ולא "השרת לא הגיב" על הכול.
 * @param {string} email @param {string} name
 * @param {{ emailVerified?: boolean }} [opts] האם Google אישר שהאימייל שייך לו
 * @returns {Promise<{jwt:string, user:{id:string,name:string,email:string}} | {error:'blocked'|'unconfirmed'|'server'}>}
 */
export async function strapiGoogleUpsert(email, name, { emailVerified = false } = {}) {
	const emailLc = String(email).trim().toLowerCase();
	/** @param {string} step @param {unknown} [detail] */
	const fail = (step, detail = '') => {
		console.error(`[google-auth] failed at ${step}`, detail);
		return /** @type {const} */ ({ error: 'server' });
	};

	const claim = async () => {
		if (!emailVerified) return false;
		try {
			return await claimUnconfirmedGoogleAccount(emailLc);
		} catch (e) {
			console.error('[google-auth] claim unconfirmed failed', e instanceof Error ? e.message : e);
			return false;
		}
	};

	// חשבון קיים אבל לא מאושר (נרשם פעם דרך Google ונתקע) — מאשרים לפני הכול
	await claim();

	// קיים? מנפיקים JWT ישירות.
	let { jwt, status } = await issueSsoJwt(emailLc);
	if (!jwt && status === 403) return { error: 'blocked' };
	if (!jwt) {
		// לא קיים — נרשמים עם סיסמה אקראית שלא נשמרת (ולכן לא ניתנת לגזירה).
		const username =
			(emailLc.split('@')[0] || 'user').replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 24) +
			'_' +
			randomBytes(3).toString('hex');
		const password = randomBytes(32).toString('base64url');
		try {
			const reg = await strapiRegister(username, emailLc, password);
			jwt = reg?.jwt ?? null;
		} catch (e) {
			// נרשם בין-לבין דרך אתר אחר? ממשיכים ל-issue-jwt למטה.
			console.warn('[google-auth] register failed', e instanceof Error ? e.message.slice(0, 200) : e);
		}
		if (!jwt) {
			// אישור-מייל דלוק: ההרשמה יוצרת משתמש לא מאושר ולא מחזירה JWT.
			await claim();
			({ jwt, status } = await issueSsoJwt(emailLc));
			if (!jwt && status === 403) return { error: 'blocked' };
		}
	}
	if (!jwt) return fail('issue-jwt', { status });

	let me = await getStrapiMe(jwt);
	if (!me?.email && (await claim())) me = await getStrapiMe(jwt);
	if (!me?.email) return emailVerified ? fail('users/me') : { error: 'unconfirmed' };
	return {
		jwt,
		user: { id: String(me.id), name: displayName(me) || name, email: me.email }
	};
}

// ── Businesses (idx-business) ────────────────────────────────

export const OWNER_EMAIL = 'yahavanter@gmail.com';

/**
 * סופר-אדמין — בעל האתר או app_role=super_admin. בנוסף לכל סמכויות האדמין,
 * רשאי גם למחוק רשומות לצמיתות (עסקים, פרסומות, ביקורות, דיווחים).
 * @param {any} me
 */
const isSuperAdmin = (me) => {
	const email = String(me?.email ?? '')
		.trim()
		.toLowerCase();
	return email === OWNER_EMAIL || me?.app_role === 'super_admin';
};
export { isSuperAdmin };

/**
 * אדמין (או סופר-אדמין) — רשאי לאשר/לדחות/להקפיא עסקים ופרסומות ולערוך כרטיסיות.
 * לכל אתר אדמין משלו: כאן מכובד רק idx_admin (אדמיני אתרים אחרים, כמו ch_admin
 * של חכמי העדה, לא מקבלים גישה).
 * @param {any} me
 */
const isPrivileged = (me) => {
	if (isSuperAdmin(me)) return true;
	return me?.app_role === 'idx_admin';
};
export { isPrivileged };

// ── ניהול אדמינים (users-permissions, רשימת המשתמשים המשותפת) ──
// מינוי אדמין = קביעת app_role על המשתמש. לכל אתר אדמין משלו — כאן מנהלים
// רק את אדמיני האינדקס (idx_admin) והסופר-אדמינים; תפקידים של אתרים אחרים
// (למשל ch_admin של חכמי העדה) לא מוצגים ולא ניתנים למינוי מכאן.
export const ADMIN_ROLES = ['super_admin', 'idx_admin'];

// אובייקט המשתמש המלא מכיל שדות רגישים (שאלות אבטחה, totp_secret) —
// לעולם לא מחזירים אותו ללקוח; ממפים לצורה רזה בלבד.
/** @param {any} u */
const toSlimUser = (u) => ({
	id: u.id,
	name: displayName(u),
	email: u.email || '',
	app_role: u.app_role || 'user',
	created_at: u.createdAt || '',
	registered_site: u.registered_site || ''
});

/** כל המשתמשים בעלי תפקיד ניהולי. @returns {Promise<any[]>} */
export async function listAdminUsers() {
	const qs =
		ADMIN_ROLES.map((r, i) => `filters[app_role][$in][${i}]=${r}`).join('&') +
		'&pagination[pageSize]=200&sort=id:asc';
	const arr = await apiJson(`/api/users?${qs}`);
	return (Array.isArray(arr) ? arr : []).map(toSlimUser);
}

/** חיפוש משתמשים למינוי — לפי אימייל / שם משתמש / כינוי. @param {string} q */
export async function searchUsers(q) {
	const enc = encodeURIComponent(q);
	const qs =
		`filters[$or][0][email][$containsi]=${enc}` +
		`&filters[$or][1][username][$containsi]=${enc}` +
		`&filters[$or][2][nickname][$containsi]=${enc}` +
		'&pagination[pageSize]=20&sort=id:desc';
	const arr = await apiJson(`/api/users?${qs}`);
	return (Array.isArray(arr) ? arr : []).map(toSlimUser);
}

/**
 * הטלפון בפרופיל המשתמש — המפתח שבו המערכת מזהה כרטיסייה ותיקה כשייכת
 * למשתמש (ראו ownerMatch.js). לא נחשף ללקוח (רק תוצאת ההתאמה).
 * @param {string|number} userId @returns {Promise<string>}
 */
export async function getUserPhone(userId) {
	try {
		const res = await api(`/api/users/${encodeURIComponent(String(userId))}?fields[0]=phone`);
		if (!res.ok) return '';
		const u = await res.json().catch(() => null);
		return String(u?.phone ?? '');
	} catch {
		return '';
	}
}

/**
 * עדכון הטלפון בפרופיל המשתמש. נקרא רק מהאזור האישי ורק על המשתמש
 * המחובר עצמו — הטלפון הוא נתון מוצהר (אין אימות SMS), ולכן הוא משמש
 * להצעת התאמה בלבד; הבעלות עצמה ניתנת רק באישור אדמין.
 * @param {string|number} userId @param {string} phone
 */
export async function setUserPhone(userId, phone) {
	return apiJson(`/api/users/${encodeURIComponent(String(userId))}`, {
		method: 'PUT',
		body: JSON.stringify({ phone })
	});
}

/**
 * הפרופיל של המשתמש כפי שהוא ברשומה המשותפת של הרשת — הערכים שמוצגים
 * לו באזור האישי כשאין לו דריסה מקומית (ראו profileStore.js).
 * @param {string|number} userId @returns {Promise<{name: string, phone: string}>}
 */
export async function getUserProfile(userId) {
	try {
		const res = await api(
			`/api/users/${encodeURIComponent(String(userId))}` +
				'?fields[0]=phone&fields[1]=nickname&fields[2]=username&fields[3]=email'
		);
		if (!res.ok) return { name: '', phone: '' };
		const u = await res.json().catch(() => null);
		return { name: u ? displayName(u) : '', phone: String(u?.phone ?? '') };
	} catch {
		return { name: '', phone: '' };
	}
}

/**
 * עדכון הפרופיל ברשומה המשותפת — כלומר בכל אתרי יוצאים לחירות בבת אחת.
 * נקרא רק על המשתמש המחובר עצמו, ורק כשהוא בחר במפורש "בכל האתרים".
 * שם התצוגה נכתב ל-nickname ולא ל-username: username הוא מזהה ההתחברות
 * (ייחודי, נוצר בהרשמה) ושינוי שלו היה מנתק את המשתמש מהחשבון שלו.
 * users-permissions מצפה לגוף שטוח, בלי עטיפת data.
 * @param {string|number} userId @param {{name?: string, phone?: string}} patch
 */
export async function setUserProfile(userId, patch) {
	/** @type {Record<string, string>} */
	const body = {};
	if (patch.name !== undefined) body.nickname = patch.name;
	if (patch.phone !== undefined) body.phone = patch.phone;
	if (!Object.keys(body).length) return null;
	return apiJson(`/api/users/${encodeURIComponent(String(userId))}`, {
		method: 'PUT',
		body: JSON.stringify(body)
	});
}

/**
 * כל המשתמשים הרשומים, בצורה רזה — למנוע ההתאמה בלבד. הרשימה משותפת
 * לכל אתרי הרשת והיא קטנה (מאות בודדות), ולכן נשלפת בשלמותה ומותאמת
 * בזיכרון; כך אין קריאת רשת לכל כרטיסייה בנפרד.
 * @returns {Promise<{id:string,email:string,phone:string,name:string}[]>}
 */
export async function listUsersSlim() {
	// בקשה אחת: /api/users מתעלם מ-pagination ומחזיר את כולם. לולאת עמודים כאן משכה
	// את כל הרשימה 10 פעמים ברצף, ועיכבה כל כניסה של מנהל לאתר
	const arr = await apiJson(
		'/api/users?fields[0]=email&fields[1]=phone&fields[2]=username&fields[3]=nickname&sort=id:asc'
	);
	return (Array.isArray(arr) ? arr : []).map((u) => ({
		id: String(u.id),
		email: String(u.email ?? ''),
		phone: String(u.phone ?? ''),
		name: displayName(u)
	}));
}

/**
 * רשומת המשתמש המלאה לפי מזהה, בטוקן השרת — לשכבת הזהות בלבד (/api/me/avatar).
 * מכילה שדות רגישים: לעולם לא נשלחת ללקוח. null = לא נמצא; זורק כש-Strapi לא ענה.
 * @param {string|number} userId @returns {Promise<any|null>}
 */
export async function getUserRaw(userId) {
	const res = await api(`/api/users/${encodeURIComponent(String(userId))}`, {
		signal: AbortSignal.timeout(6000)
	});
	if (res.status === 404 || res.status === 400) return null;
	if (!res.ok) throw new Error(`strapi /api/users/:id → ${res.status}`);
	const u = await res.json().catch(() => null);
	return u?.id ? u : null;
}

/**
 * רשומת המשתמש המלאה לפי אימייל (בלי הבדל אותיות), בטוקן השרת — לשכבת הזהות בלבד
 * (החשבון המשותף "גולש לדוגמה", viewAsAuth.js). null = לא נמצא; זורק כש-Strapi לא ענה.
 * @param {string} email @returns {Promise<any|null>}
 */
export async function findUserByEmail(email) {
	const qs = `filters[email][$eqi]=${encodeURIComponent(email)}&start=0&limit=2`;
	const res = await api(`/api/users?${qs}`, { signal: AbortSignal.timeout(6000) });
	if (!res.ok) throw new Error(`strapi /api/users?email → ${res.status}`);
	const arr = await res.json().catch(() => null);
	const hits = Array.isArray(arr) ? arr.filter((u) => String(u?.email ?? '').toLowerCase() === email.toLowerCase()) : [];
	return hits.length === 1 ? hits[0] : null;
}

/** משתמש בודד (רזה) לבדיקות הגנה לפני שינוי תפקיד. @param {string|number} userId */
export async function getUserSlim(userId) {
	const res = await api(`/api/users/${encodeURIComponent(String(userId))}`);
	if (!res.ok) return null;
	const u = await res.json().catch(() => null);
	return u?.id ? toSlimUser(u) : null;
}

/**
 * קביעת app_role למשתמש. users-permissions מצפה לגוף שטוח (בלי עטיפת data).
 * @param {string|number} userId @param {string} role
 */
export async function setUserRole(userId, role) {
	return apiJson(`/api/users/${encodeURIComponent(String(userId))}`, {
		method: 'PUT',
		body: JSON.stringify({ app_role: role })
	});
}

const BIZ_POPULATE = 'populate[logo]=true&populate[banners]=true';

// דף הבית שולף את כל העסקים בכל כניסה (~240KB). מטמון של דקה, וכניסות במקביל חולקות שליפה אחת
const APPROVED_TTL_MS = 60_000;
/** @type {{ at: number, rows: Promise<any[]> } | null} */
let approvedCache = null;

/** כל העסקים המאושרים, ממוינים מהחדש לישן. @returns {Promise<any[]>} */
export function listApprovedBusinesses() {
	if (approvedCache && Date.now() - approvedCache.at < APPROVED_TTL_MS) return approvedCache.rows;
	const qs = `filters[status][$eq]=approved&${BIZ_POPULATE}&sort=createdAt:desc&pagination[pageSize]=1000`;
	const rows = apiJson(`/api/idx-businesses?${qs}`, { signal: AbortSignal.timeout(15_000) }).then(
		(data) => (Array.isArray(data?.data) ? data.data : [])
	);
	const entry = { at: Date.now(), rows };
	approvedCache = entry;
	rows.catch(() => {
		if (approvedCache === entry) approvedCache = null; // כשל לא נשמר במטמון
	});
	return rows;
}

/**
 * עסק בודד לפי documentId (רק אם approved). ה-relation user נשלף (id בלבד)
 * כדי שדף העסק יידע מי הבעלים — מי רשאי לערוך ומי יכול לדרוש בעלות.
 * הוא אינו נחשף ללקוח: toBusiness לא ממפה אותו.
 * @param {string} documentId
 */
export async function getBusiness(documentId) {
	const qs = `${BIZ_POPULATE}&populate[user][fields][0]=id`;
	const res = await api(`/api/idx-businesses/${encodeURIComponent(documentId)}?${qs}`);
	if (!res.ok) return null;
	const data = await res.json().catch(() => null);
	const b = data?.data;
	return b && b.status === 'approved' ? b : null;
}

/**
 * העסקים ששויכו למשתמש מסוים, בכל סטטוס — לאזור האישי. השיוך נשמר בשני
 * מפתחות (relation user + user_id), ולכן מחפשים בשניהם וממזגים.
 *
 * כאן *רק* בעלות אמיתית: כרטיסייה שרק מתאימה לטלפון של המשתמש אינה שלו
 * עדיין (הטלפון בפרופיל הוא נתון מוצהר שהמשתמש עצמו עורך). התאמות כאלה
 * מוצעות לו כ"בקשת בעלות" — ראו ownerMatch.js ו-claimsStore.js.
 * כל שאילתה נכשלת בנפרד ולא מפילה את השאר.
 * @param {{id?: string|number}} owner
 * @returns {Promise<any[]>}
 */
export async function listBusinessesByOwner({ id }) {
	if (!id) return [];
	const tail = `&${BIZ_POPULATE}&sort=createdAt:desc&pagination[pageSize]=100`;
	const enc = encodeURIComponent(String(id));
	const queries = [`filters[user][id][$eq]=${enc}${tail}`, `filters[user_id][$eq]=${enc}${tail}`];

	const results = await Promise.all(
		queries.map((qs) => apiJson(`/api/idx-businesses?${qs}`).catch(() => null))
	);
	/** @type {Map<string, any>} */
	const byDoc = new Map();
	for (const r of results) {
		for (const b of Array.isArray(r?.data) ? r.data : []) {
			if (b?.documentId) byDoc.set(b.documentId, b);
		}
	}
	return [...byDoc.values()].sort((a, b) =>
		String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
	);
}

/**
 * כל הכרטיסיות עם השדות הדרושים למנוע ההתאמה בלבד (טלפון, אימייל הבעלים
 * שב-extra_fields, ומי הבעלים אם יש). בלי מדיה ובלי תיאורים.
 * @returns {Promise<any[]>}
 */
export async function listBusinessesForMatch() {
	const fields = ['name', 'phone', 'city', 'category', 'status', 'extra_fields', 'user_id']
		.map((f, i) => `fields[${i}]=${f}`)
		.join('&');
	const data = await apiJson(
		`/api/idx-businesses?${fields}&populate[user][fields][0]=id&pagination[pageSize]=1000`
	);
	return Array.isArray(data?.data) ? data.data : [];
}

/**
 * כמה עסקים הגיש אדם עד היום — למכסת ההגשות (טופס "הוסף עסק"). מזהים אותו
 * לפי משתמש מחובר (user / user_id) או לפי האימייל שמולא בטופס (extra_fields.owner_email).
 * בקשה שנדחתה לא נספרת: היא לא נכנסה לאתר, ולא צריכה לנעול את המגיש.
 * @param {{userId?: string|number|null, email?: string}} who
 * @returns {Promise<number>}
 */
export async function countSubmitterBusinesses({ userId, email }) {
	const mail = String(email ?? '').trim().toLowerCase();
	const uid = userId ? String(userId) : '';
	if (!mail && !uid) return 0;
	const rows = await listBusinessesForMatch();
	return rows.filter((/** @type {any} */ b) => {
		if (b?.status === 'rejected') return false;
		const ownerMail = String(b?.extra_fields?.owner_email ?? '').trim().toLowerCase();
		const ownerId = String(b?.user_id ?? b?.user?.id ?? '');
		return (uid && ownerId === uid) || (mail && ownerMail === mail);
	}).length;
}

/**
 * שיוך כרטיסייה לבעלים (אחרי אישור בקשת בעלות). נכתב בשני המפתחות —
 * relation user וגם user_id — כי שניהם משמשים לזיהוי הבעלים, וגם
 * האימייל נשמר ב-extra_fields כדי שהזיהוי יעבוד גם בלי הטלפון.
 * ה-extra_fields ממוזג ולא נדרס: Strapi מחליף עמודת json במלואה.
 *
 * השיוך אינו פותח את הכרטיסייה לעריכה מיד: בעל העסק יידרש לאשר את תנאי
 * הקהילה לפני שיקבל גישה (ראו $lib/terms.js).
 * @param {string} documentId @param {{id: string|number, email?: string}} owner
 */
export async function assignBusinessOwner(documentId, owner) {
	const current = await getBusinessAdmin(documentId);
	const extra =
		current?.extra_fields && typeof current.extra_fields === 'object'
			? { ...current.extra_fields }
			: {};
	const email = String(owner.email ?? '')
		.trim()
		.toLowerCase();
	if (email) extra.owner_email = email;
	const numericId = Number(owner.id);
	return updateBusiness(documentId, {
		user: Number.isFinite(numericId) ? numericId : owner.id,
		user_id: String(owner.id),
		extra_fields: extra
	});
}

/**
 * ניתוק בעלות מכרטיסייה — היא חוזרת להיות "בלי בעלים", אפשר לדרוש אותה
 * מחדש, והבעלים הקודם מאבד את זכות העריכה. שני מפתחות הבעלות מתאפסים.
 *
 * owner_email *לא* נמחק: אותה עמודה משמשת גם כאימייל הקשר של העסק (טופס
 * ההגשה והעריכה כותבים אליה), ומחיקתה הייתה מוחקת נתון של הכרטיסייה.
 * התוצאה גם רצויה — הכרטיסייה חוזרת להיות "מועמדת להתאמה" כמו כל כרטיסייה
 * שהוזרמה בייבוא.
 * @param {string} documentId
 */
export async function releaseBusinessOwner(documentId) {
	return updateBusiness(documentId, { user: null, user_id: null });
}

/** יצירת עסק (status=pending נכפה ב-controller). @param {Record<string,any>} data */
export async function createBusiness(data) {
	return apiJson('/api/idx-businesses', { method: 'POST', body: JSON.stringify({ data }) });
}

/**
 * רשומות שכבר קיימות במאגר ואולי הן העסק שמגישים עכשיו — בכל סטטוס — כדי
 * שהגשה חוזרת לא תהפוך לכרטיס כפול: אותם פרטי קשר, ושם זהה או שם שמרחיב
 * את השני (ראו $lib/businessDedupe.js). טופס ההגשה מחליט מה לעשות בכל אחת.
 *
 * השאילתה רק מצמצמת מועמדים (שם זהה, טלפון זהה, או אותן 7 ספרות אחרונות של
 * הטלפון בכל פורמט); ההכרעה נעשית ב-JS עם isPossiblySameBusiness.
 * @param {{name:string, phone?:string, email?:string}} v
 * @returns {Promise<any[]>} מהוותיק לחדש
 */
export async function findSubmittedTwins(v) {
	const name = String(v.name ?? '').trim();
	const phone = String(v.phone ?? '').trim();
	const tail = phone.replace(/\D/g, '').slice(-7);
	if (!name) return [];
	const or = [`filters[$or][0][name][$eqi]=${encodeURIComponent(name)}`];
	if (phone) or.push(`filters[$or][1][phone][$eq]=${encodeURIComponent(phone)}`);
	if (tail.length === 7) or.push(`filters[$or][2][phone][$contains]=${encodeURIComponent(tail)}`);
	const qs = `${or.join('&')}&${BIZ_POPULATE}&sort=createdAt:asc&pagination[pageSize]=50`;
	const data = await apiJson(`/api/idx-businesses?${qs}`);
	const rows = Array.isArray(data?.data) ? data.data : [];
	const probe = { name, phone, extra_fields: { owner_email: String(v.email ?? '').toLowerCase() } };
	return rows.filter((/** @type {any} */ b) => isPossiblySameBusiness(probe, b));
}

/** מונה חשיפת-טלפון אטומי; מחזיר את הטלפון. @param {string} documentId */
export async function revealPhone(documentId) {
	const res = await api(`/api/idx-businesses/${encodeURIComponent(documentId)}/reveal-phone`, {
		method: 'POST'
	});
	if (!res.ok) return { ok: false, phone: '' };
	return res.json();
}

/** מונה צפיות אטומי. @param {string} documentId */
export async function trackView(documentId) {
	await api(`/api/idx-businesses/${encodeURIComponent(documentId)}/view`, { method: 'POST' }).catch(
		() => {}
	);
}

// ── Reviews (idx-review) ─────────────────────────────────────

/** ביקורות מאושרות לעסק (לפי documentId של העסק). @param {string} businessDocId */
export async function listReviews(businessDocId) {
	const qs =
		`filters[status][$eq]=approved&filters[business][documentId][$eq]=${encodeURIComponent(businessDocId)}` +
		`&sort=submitted_at:desc&pagination[pageSize]=200`;
	const data = await apiJson(`/api/idx-reviews?${qs}`);
	return Array.isArray(data?.data) ? data.data : [];
}

/** יצירת ביקורת (status=pending נכפה ב-controller). @param {Record<string,any>} data @param {string} [jwt] */
export async function createReview(data, jwt) {
	return apiJson('/api/idx-reviews', {
		method: 'POST',
		body: JSON.stringify({ data }),
		token: jwt // אם מחובר — לזהות בעלים; אחרת token השרת
	});
}

/**
 * הביקורת שהמשתמש כבר כתב על העסק, בכל סטטוס — כולל pending ו-rejected.
 * מכאן שאדם לא יכול להגיש שוב בזמן שהראשונה ממתינה לאישור, ולא יכול לנסות
 * שוב אחרי דחייה. השאילתה על user_id (מחרוזת) ולא על ה-relation, כי זה השדה
 * שה-controller ממלא מ-ctx.state.user.
 *
 * הערה: user_id מתמלא רק כשהבקשה יוצאת עם ה-JWT של המשתמש, כלומר רק אחרי
 * ש-'api::idx-review.idx-review.create' נוסף לתפקיד authenticated בבאקאנד
 * (community-backend/src/index.ts). עד אז השדה ריק בכל השורות והבדיקה כאן
 * לא תתפוס דבר — היא לא שוברת כלום, פשוט עדיין לא חוסמת.
 * @param {string} businessDocId @param {string} userId @returns {Promise<any|null>}
 */
export async function findUserReview(businessDocId, userId) {
	if (!businessDocId || !userId) return null;
	const qs =
		`filters[business][documentId][$eq]=${encodeURIComponent(businessDocId)}` +
		`&filters[user_id][$eq]=${encodeURIComponent(userId)}` +
		`&fields[0]=status&pagination[pageSize]=1`;
	const data = await apiJson(`/api/idx-reviews?${qs}`);
	return Array.isArray(data?.data) && data.data.length ? data.data[0] : null;
}

// ── Reports (idx-report) ─────────────────────────────────────

/** דיווח על עסק המפר את מדיניות הקהילה (token-only, לא ציבורי). @param {Record<string,any>} data */
export async function createReport(data) {
	return apiJson('/api/idx-reports', { method: 'POST', body: JSON.stringify({ data }) });
}

// ── Upload ───────────────────────────────────────────────────

/** העלאת תמונה ל-Strapi media; מחזיר id או null. @param {File} file */
export async function uploadImage(file) {
	const fd = new FormData();
	fd.append('files', file, file.name);
	const res = await api('/api/upload', { method: 'POST', body: fd });
	if (!res.ok) return null;
	const arr = await res.json().catch(() => null);
	return Array.isArray(arr) && arr[0]?.id ? arr[0].id : null;
}

/**
 * כמו uploadImage, אבל מחזיר גם כתובת מוחלטת — לתמונות שנשמרות כ-URL
 * ב-KV (תמונות הקטגוריות) ולא כקשר מדיה על רשומה.
 * @param {File} file
 * @returns {Promise<{ id: number, url: string } | null>}
 */
export async function uploadImageMeta(file) {
	const fd = new FormData();
	fd.append('files', file, file.name);
	const res = await api('/api/upload', { method: 'POST', body: fd });
	if (!res.ok) return null;
	const arr = await res.json().catch(() => null);
	const m = Array.isArray(arr) ? arr[0] : null;
	if (!m?.id || !m?.url) return null;
	const url = String(m.url);
	return { id: m.id, url: url.startsWith('http') ? url : STRAPI_URL + url };
}

// ── Moderation (מסך /admin) ──────────────────────────────────
// כל הקריאות server-side עם STRAPI_TOKEN (trusted) — רואות pending ורשאיות לשנות status.

/** עסקים שממתינים לאישור. @returns {Promise<any[]>} */
export async function listPendingBusinesses() {
	const qs = `filters[status][$eq]=pending&${BIZ_POPULATE}&sort=createdAt:desc&pagination[pageSize]=200`;
	const data = await apiJson(`/api/idx-businesses?${qs}`);
	return Array.isArray(data?.data) ? data.data : [];
}

/** ביקורות שממתינות לאישור (עם העסק המקושר). @returns {Promise<any[]>} */
export async function listPendingReviews() {
	const qs =
		'filters[status][$eq]=pending&populate[business][fields][0]=name&populate[business][fields][1]=documentId' +
		'&sort=createdAt:desc&pagination[pageSize]=200';
	const data = await apiJson(`/api/idx-reviews?${qs}`);
	return Array.isArray(data?.data) ? data.data : [];
}

/** דיווחים פתוחים (pending/reviewing). @returns {Promise<any[]>} */
export async function listOpenReports() {
	const qs =
		'filters[status][$in][0]=pending&filters[status][$in][1]=reviewing&sort=createdAt:desc&pagination[pageSize]=200';
	const data = await apiJson(`/api/idx-reports?${qs}`);
	return Array.isArray(data?.data) ? data.data : [];
}

/**
 * ספירה בלבד — שולף שורה אחת וקורא את meta.pagination.total. משמש את בועת
 * ההתראה שרצה בכל טעינת עמוד אצל אדמין; שליפת הרשימות המלאות שם הייתה בזבוז.
 * @param {string} collection @param {string} filters @returns {Promise<number>}
 */
async function countBy(collection, filters) {
	try {
		const data = await apiJson(`/api/${collection}?${filters}&pagination[pageSize]=1`);
		return Number(data?.meta?.pagination?.total) || 0;
	} catch {
		return 0;
	}
}

/** כמה עסקים ממתינים לאישור. @returns {Promise<number>} */
export const countPendingBusinesses = () =>
	countBy('idx-businesses', 'filters[status][$eq]=pending');

/** כמה ביקורות ממתינות לאישור. @returns {Promise<number>} */
export const countPendingReviews = () => countBy('idx-reviews', 'filters[status][$eq]=pending');

/** כמה דיווחים פתוחים (pending/reviewing). @returns {Promise<number>} */
export const countOpenReports = () =>
	countBy('idx-reports', 'filters[status][$in][0]=pending&filters[status][$in][1]=reviewing');

/** כמה כרטיסיות יש במאגר בסך הכל. @returns {Promise<number>} */
export const countAllBusinesses = () => countBy('idx-businesses', '');

const COLLECTION = /** @type {const} */ ({
	business: 'idx-businesses',
	review: 'idx-reviews',
	report: 'idx-reports'
});

/**
 * שינוי status של פריט מודרציה. @param {'business'|'review'|'report'} kind
 * @param {string} documentId @param {string} status
 */
export async function setStatus(kind, documentId, status) {
	const path = COLLECTION[kind];
	if (!path) throw new Error(`kind לא ידוע: ${kind}`);
	return apiJson(`/api/${path}/${encodeURIComponent(documentId)}`, {
		method: 'PUT',
		body: JSON.stringify({ data: { status } })
	});
}

/**
 * מחיקה לצמיתות — סופר-אדמין בלבד (נאכף ב-actions של הפאנל).
 * @param {'business'|'review'|'report'} kind @param {string} documentId
 */
export async function deleteItem(kind, documentId) {
	const path = COLLECTION[kind];
	if (!path) throw new Error(`kind לא ידוע: ${kind}`);
	const res = await api(`/api/${path}/${encodeURIComponent(documentId)}`, { method: 'DELETE' });
	if (!res.ok && res.status !== 204) {
		const text = await res.text().catch(() => '');
		throw new Error(`strapi DELETE ${path} → ${res.status} ${text.slice(0, 200)}`);
	}
}

// ── ניהול כרטיסיות (פאנל /admin) ─────────────────────────────

/** כל העסקים בכל סטטוס — לטאב "כרטיסיות". @returns {Promise<any[]>} */
export async function listAllBusinesses() {
	const qs = `${BIZ_POPULATE}&sort=createdAt:desc&pagination[pageSize]=1000`;
	const data = await apiJson(`/api/idx-businesses?${qs}`);
	return Array.isArray(data?.data) ? data.data : [];
}

/**
 * כל הכרטיסיות עם השדות הדרושים לסטטיסטיקה בלבד (בלי לוגו/באנרים/תיאורים) —
 * מסך /admin/stats שולף 92 רשומות, ואין סיבה לגרור איתן מדיה.
 * @returns {Promise<any[]>}
 */
export async function listBusinessesForStats() {
	const fields = [
		'name',
		'category',
		'subcategory',
		'city',
		'status',
		'discount',
		'view_count',
		'phone_reveal_count',
		'rating_avg',
		'rating_count',
		'createdAt'
	]
		.map((f, i) => `fields[${i}]=${f}`)
		.join('&');
	const data = await apiJson(`/api/idx-businesses?${fields}&pagination[pageSize]=1000`);
	return Array.isArray(data?.data) ? data.data : [];
}

/**
 * עמודת ה-json של כל הכרטיסיות המאושרות — ומשם התגיות בלבד. בלי שם, בלי
 * מדיה ובלי תיאורים: הקורא היחיד הוא מאגר ההצעות של שדה התגיות
 * (ראו tagPool.js), והוא צריך רשימת מילים ולא כרטיסיות.
 * @returns {Promise<any[]>}
 */
export async function listBusinessExtraFields() {
	const data = await apiJson(
		'/api/idx-businesses?filters[status][$eq]=approved&fields[0]=extra_fields&pagination[pageSize]=1000'
	);
	return Array.isArray(data?.data) ? data.data : [];
}

/**
 * הביקורות עם השדות הדרושים לסטטיסטיקה (דירוג, סטטוס, תאריך).
 * @returns {Promise<any[]>}
 */
export async function listReviewsForStats() {
	const qs =
		'fields[0]=rating&fields[1]=status&fields[2]=submitted_at' +
		'&populate[business][fields][0]=name&sort=createdAt:desc&pagination[pageSize]=500';
	const data = await apiJson(`/api/idx-reviews?${qs}`);
	return Array.isArray(data?.data) ? data.data : [];
}

/** עסק בודד בכל סטטוס (לעמוד העריכה בפאנל). @param {string} documentId */
export async function getBusinessAdmin(documentId) {
	const res = await api(`/api/idx-businesses/${encodeURIComponent(documentId)}?${BIZ_POPULATE}`);
	if (!res.ok) return null;
	const data = await res.json().catch(() => null);
	return data?.data ?? null;
}

/** עדכון שדות עסק מפאנל הניהול. @param {string} documentId @param {Record<string,any>} data */
export async function updateBusiness(documentId, data) {
	return apiJson(`/api/idx-businesses/${encodeURIComponent(documentId)}`, {
		method: 'PUT',
		body: JSON.stringify({ data })
	});
}

// ── Ads — ראו src/lib/server/adsStore.js ─────────────────────
// ניהול הפרסומות (submitted-ads) פורט מהקהילה וחי בקובץ נפרד.

/**
 * חישוב-מחדש של דירוג העסק מהביקורות המאושרות שלו (best-effort). נקרא אחרי
 * אישור/דחיית ביקורת עם ה-documentId של העסק (שמסך המודרציה כבר מחזיק).
 * @param {string} bizDocId
 */
export async function recomputeBusinessRating(bizDocId) {
	if (!bizDocId) return;
	try {
		await api(`/api/idx-businesses/${encodeURIComponent(bizDocId)}/recompute-rating`, {
			method: 'POST'
		});
	} catch {
		/* best-effort — לא מפיל את פעולת המודרציה */
	}
}
