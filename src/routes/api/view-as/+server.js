import { json } from '@sveltejs/kit';
import { getUserRaw } from '$lib/server/strapi.js';
import { setViewAs } from '$lib/server/viewAs.js';
import { mayViewAs, viewAsName, viewAsRoleOf } from '$lib/server/viewAsAuth.js';
import { listAdmins, searchPeople } from '$lib/server/viewAsPeople.js';

// "התחבר כ…" (הפס הצף ViewAsUser.svelte) — ראו lib/server/viewAs.js. החוזה המשותף לכל אתרי
// הרשת: ~/.claude/patterns/view-as.md. כאן תמיד לפי הזהות האמיתית (locals.realUser), גם
// כשכבר צופים בשם מישהו אחר.

/** @param {App.Locals} locals */
const realUser = (locals) => (locals.viewAs ? (locals.realUser ?? null) : locals.user);

const LISTS = [
	{ key: 'admins', icon: '🛡️', label: 'התחבר כמנהל/ת', tip: 'סופר-אדמין ומנהלי האינדקס' },
	{
		key: 'users',
		icon: '👤',
		label: 'התחבר כמשתמש/ת',
		tip: 'בלי חיפוש: בעלי עסקים באתר. אפשר לחפש לפי שם, אימייל או טלפון',
		search: true
	}
];

const ONLY_ADMINS = 'הצפייה בשם אחרים פתוחה למנהלי האינדקס בלבד';

/**
 * בלי list — המצב: מה מותר לפי הזהות האמיתית, ובשם מי צופים עכשיו.
 * ?list=admins | users (&q=) — את מי אפשר לבחור. למנהלים בלבד.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ locals, url, setHeaders }) {
	setHeaders({ 'cache-control': 'private, no-store' });
	const real = realUser(locals);
	const role = viewAsRoleOf(real);
	if (!url.searchParams.has('list')) {
		return json({
			success: true,
			admin: !!role,
			superAdmin: role === 'super_admin',
			guestOk: !!role,
			viewAs: locals.viewAs ? { guest: locals.viewAs.guest, name: locals.viewAs.name } : null,
			lists: role ? LISTS : []
		});
	}
	if (!real || !role) return json({ success: false, people: [], message: ONLY_ADMINS }, { status: 403 });
	const list = url.searchParams.get('list');
	const q = (url.searchParams.get('q') ?? '').slice(0, 80);
	// רק מי שמותר לצפות בשמו (לא את עצמי; מנהל/ת האינדקס — לא סופר-אדמין ולא הבעלים)
	/** @param {{ id: string, app_role: string, email: string }} u */
	const allow = (u) => mayViewAs(role, real, u);
	try {
		const people = list === 'admins' ? await listAdmins(allow) : await searchPeople(q, allow);
		return json({ success: true, people });
	} catch (e) {
		console.warn('[view-as] list failed:', list, e instanceof Error ? e.message : e);
		return json({ success: false, people: [], message: 'הרשימה לא נטענה — נסו שוב בעוד רגע' }, { status: 503 });
	}
}

/**
 * { mode: 'real' } — חזרה לחשבון שלי · { mode: 'guest' } — אורח (רק מוריד הרשאות)
 * { mode: 'as', userId } — צפייה בשם אדם, למנהלים בלבד (נבדק שוב בכל בקשה ב-hooks.server.js)
 * @type {import('./$types').RequestHandler}
 */
export async function POST({ locals, request, cookies, url }) {
	/** @type {{ mode?: unknown, userId?: unknown }} */
	let body = {};
	try {
		body = await request.json();
	} catch {
		/* גוף ריק */
	}
	const mode = String(body?.mode ?? '');
	const secure = url.protocol === 'https:';

	if (mode === 'real') {
		setViewAs(cookies, null);
		return json({ success: true });
	}
	if (mode === 'guest') {
		setViewAs(cookies, { guest: true }, secure);
		return json({ success: true });
	}
	if (mode === 'as') {
		const real = realUser(locals);
		if (!real) return json({ success: false, message: 'צריך להתחבר כדי לצפות בשם מישהו אחר' }, { status: 401 });
		const role = viewAsRoleOf(real);
		if (!role) return json({ success: false, message: ONLY_ADMINS }, { status: 403 });
		/** @type {any} */
		let u = null;
		try {
			u = await getUserRaw(String(body?.userId ?? '').trim());
		} catch {
			return json({ success: false, message: 'השרת המשותף לא ענה — נסו שוב בעוד רגע' }, { status: 503 });
		}
		if (!u) return json({ success: false, message: 'המשתמש/ת לא נמצא/ה — אולי החשבון נמחק. רעננו את הרשימה' }, { status: 404 });
		if (u.blocked) {
			return json(
				{ success: false, message: 'החשבון הזה חסום ולא יכול להתחבר בכלל — הוא רואה את האתר כמו אורח. בחרו "הכנס כאורח"' },
				{ status: 403 }
			);
		}
		if (!mayViewAs(role, real, u)) {
			const message =
				String(u.id) === String(real.id)
					? 'זה החשבון שלך — כדי לראות אותו לחצו "חזרה" בפס שבפינה'
					: 'מנהל/ת האינדקס לא יכול/ה לצפות בשם סופר-אדמין או בעל האתר';
			return json({ success: false, message }, { status: 403 });
		}
		setViewAs(cookies, { guest: false, id: String(u.id) }, secure);
		return json({ success: true, name: viewAsName(u) });
	}
	return json({ success: false, message: 'בחירה לא מוכרת — רעננו את הדף ונסו שוב' }, { status: 400 });
}
