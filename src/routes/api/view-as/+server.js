import { json } from '@sveltejs/kit';
import { VIEW_AS_NAMES, setViewAs } from '$lib/server/viewAs.js';
import { MEMBER_MISSING, mayViewAs, memberAccount } from '$lib/server/viewAsAuth.js';

// "צפה כ…" (הפס הצף ViewAsUser.svelte) — ראו lib/server/viewAs.js. החוזה המשותף לכל אתרי
// הרשת: ~/.claude/patterns/view-as.md. שני מצבים בלבד: גולש מחובר ואורח. כאן תמיד לפי הזהות
// האמיתית (locals.realUser), גם כשכבר צופים.

/** @param {App.Locals} locals */
const realUser = (locals) => (locals.viewAs ? (locals.realUser ?? null) : locals.user);

const ONLY_ADMINS = 'הצפייה כגולש מחובר או כאורח פתוחה למנהלי האינדקס בלבד';

/**
 * המצב: האם מותר לצפות (לפי הזהות האמיתית), ואיך צופים עכשיו.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ locals, setHeaders }) {
	setHeaders({ 'cache-control': 'private, no-store' });
	const v = locals.viewAs;
	return json({
		success: true,
		admin: mayViewAs(realUser(locals)),
		viewAs: v ? { mode: v.mode, name: VIEW_AS_NAMES[v.mode] } : null
	});
}

/**
 * { mode: 'real' } — חזרה לחשבון שלי · { mode: 'member' } — גולש מחובר · { mode: 'guest' } — אורח.
 * שני המצבים למנהלים בלבד (וההרשאה נבדקת שוב בכל בקשה ב-hooks.server.js).
 * @type {import('./$types').RequestHandler}
 */
export async function POST({ locals, request, cookies, url }) {
	/** @type {{ mode?: unknown }} */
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
	if (mode !== 'member' && mode !== 'guest') {
		return json({ success: false, message: 'בחירה לא מוכרת — רעננו את הדף ונסו שוב' }, { status: 400 });
	}
	const real = realUser(locals);
	if (!real) return json({ success: false, message: 'צריך להתחבר כמנהל/ת כדי לצפות כגולש מחובר או כאורח' }, { status: 401 });
	if (!mayViewAs(real)) return json({ success: false, message: ONLY_ADMINS }, { status: 403 });
	if (mode === 'member') {
		const found = await memberAccount();
		if ('unavailable' in found) {
			return json({ success: false, message: 'השרת המשותף לא ענה — נסו שוב בעוד רגע' }, { status: 503 });
		}
		if ('missing' in found) {
			setViewAs(cookies, null);
			return json({ success: false, message: MEMBER_MISSING }, { status: 404 });
		}
	}
	setViewAs(cookies, mode, secure);
	return json({ success: true });
}
