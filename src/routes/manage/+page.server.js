import { getCrm } from '$lib/server/crmStore.js';
import { getShareLog } from '$lib/server/shareLogStore.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, setHeaders }) {
	setHeaders({ 'Cache-Control': 'private, no-store' });
	const userId = String(locals.user?.id ?? '');
	if (!userId) return { signedIn: false, crm: null, loadFailed: false, sent: [] };
	const [crm, sent] = await Promise.all([
		getCrm(userId).catch((e) => {
			console.error('[crm] load failed:', userId, e instanceof Error ? e.message : e);
			return null;
		}),
		// "למי שלחתי" — לייבוא כלקוחות בלחיצה
		getShareLog(userId)
			.then((s) => s.entries.map((e) => ({ name: e.name || '', phone: e.pretty || '' })))
			.catch(() => [])
	]);
	return { signedIn: true, crm, loadFailed: !crm, sent };
}
