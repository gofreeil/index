import { json } from '@sveltejs/kit';
import { getBusinessAdmin } from '$lib/server/strapi.js';
import { canEditBusiness } from '$lib/server/ownerMatch.js';
import { makeTicket } from '$lib/server/tvUpload.js';
import { TV_URL } from '$lib/videoEmbed.js';

/**
 * POST /api/tv-upload { businessId, air } → { ticket, endpoint }
 * כרטיס להעלאת סרטון לחירות TV. רק מי שרשאי לערוך את הכרטיסייה (בעלים או
 * אדמין) של עסק קיים: הסרטון מתפרסם בערוץ "עסקים" בלי אישור נוסף.
 */
export async function POST({ locals, request }) {
	const user = locals.user;
	if (!user) return json({ error: 'החיבור לחשבון פג. התחברו מחדש ונסו שוב.' }, { status: 401 });
	const body = await request.json().catch(() => null);
	const id = String(body?.businessId ?? '').slice(0, 40);
	const biz = id ? await getBusinessAdmin(id).catch(() => null) : null;
	if (!biz || !canEditBusiness(biz, user)) {
		console.error('[tv-upload] refused:', user.id, 'business', id, biz ? 'not owner' : 'not found');
		return json({ error: 'רק בעל הכרטיסייה יכול להעלות לה סרטון.' }, { status: 403 });
	}
	const ticket = makeTicket({ biz: id, name: String(biz.name ?? ''), air: Boolean(body?.air) });
	if (!ticket) {
		console.error('[tv-upload] TV_UPLOAD_SECRET is not set, upload is off');
		return json(
			{ error: 'העלאה ישירה לחירות TV לא פעילה כרגע. אפשר להדביק קישור לסרטון.' },
			{ status: 503 }
		);
	}
	return json(
		{ ticket, endpoint: `${TV_URL}/plugin/BasicEdit/biz-upload.php` },
		{ headers: { 'Cache-Control': 'private, no-store' } }
	);
}
