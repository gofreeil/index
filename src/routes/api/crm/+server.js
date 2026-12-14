import { json } from '@sveltejs/kit';
import { applyCrm } from '$lib/server/crmStore.js';

/**
 * POST /api/crm { upsert?: {אוסף: רשומות}, remove?: {אוסף: מזהים} } → { data, full }
 * המזהה נלקח תמיד מה-session, לעולם לא מהבקשה.
 */
export async function POST({ locals, request }) {
	const userId = String(locals.user?.id ?? '');
	if (!userId) return json({ error: 'unauthorized' }, { status: 401 });
	const body = await request.json().catch(() => null);
	if (!body || (!body.upsert && !body.remove))
		return json({ error: 'bad request' }, { status: 400 });
	try {
		return json(await applyCrm(userId, body), {
			headers: { 'Cache-Control': 'private, no-store' }
		});
	} catch (e) {
		const counts = Object.fromEntries(
			Object.entries(body.upsert ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])
		);
		console.error(
			'[crm] save failed:',
			userId,
			JSON.stringify(counts),
			e instanceof Error ? e.message : e
		);
		return json({ error: 'unavailable' }, { status: 502 });
	}
}
