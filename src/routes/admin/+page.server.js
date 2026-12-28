import { fail } from '@sveltejs/kit';
import {
	isPrivileged,
	isSuperAdmin,
	listPendingBusinesses,
	listAllBusinesses,
	listPendingReviews,
	listOpenReports,
	setStatus,
	deleteItem,
	recomputeBusinessRating,
	getBusinessAdmin
} from '$lib/server/strapi.js';
import { invalidatePendingCounts } from '$lib/server/pendingCounts.js';
import { autoMergePendingDuplicates } from '$lib/server/businessMerge.js';
import { notifyOwnerApproved } from '$lib/server/approvalSms.js';
import { getConfigByPrefix, setConfigValueStrict } from '$lib/server/configStore.js';

// לשונית "לפרסום": עסקים שנוספו מאז שאבי אוחנה מונה לאדמין.
const PROMO_SINCE = '2026-12-14';
// מפתח נפרד לכל עסק, כדי ששני סימונים סמוכים לא ידרסו זה את זה
const PROMO_KEY = 'promo:';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const user = locals.user;
	if (!isPrivileged(user)) return { authorized: false, user: user ?? null };

	// מוני ההמתנה (הבועות בסרגל הניווט ובהאדר) מגיעים מ-+layout.server —
	// כאן נשלפות רק הרשימות עצמן.
	let [businesses, allBusinesses, reviews, reports, promoMarks] = await Promise.all([
		listPendingBusinesses().catch(() => []),
		listAllBusinesses().catch(() => []),
		listPendingReviews().catch(() => []),
		listOpenReports().catch(() => []),
		getConfigByPrefix(PROMO_KEY)
	]);
	// אותו עסק שהוגש כמה פעמים מתאחד כאן לבד — הגרסה החדשה ביותר, ומה שחסר
	// בה נלקח מהקודמות (ראו $lib/businessDedupe.js). אף אחד לא צריך ללחוץ.
	const autoMerged = await autoMergePendingDuplicates(businesses).catch(() => 0);
	if (autoMerged) {
		invalidatePendingCounts();
		[businesses, allBusinesses] = await Promise.all([
			listPendingBusinesses().catch(() => businesses),
			listAllBusinesses().catch(() => allBusinesses)
		]);
	}
	return {
		authorized: true,
		user,
		superAdmin: isSuperAdmin(user),
		autoMerged,
		businesses,
		allBusinesses,
		// רק מאושרים: עד האישור הקישור שבהזמנה מוביל ל-404
		promo: allBusinesses
			.filter(
				(b) =>
					b.status === 'approved' &&
					b.createdAt >= PROMO_SINCE &&
					!promoMarks[b.documentId]?.removed
			)
			.map((b) => ({ business: b, mark: promoMarks[b.documentId] ?? null })),
		reviews,
		reports
	};
}

/** @type {Record<string,string[]>} */
const VALID = {
	business: ['approved', 'rejected', 'frozen', 'pending'],
	review: ['approved', 'rejected'],
	report: ['reviewing', 'resolved', 'dismissed']
};

/** @type {import('./$types').Actions} */
export const actions = {
	moderate: async ({ request, locals }) => {
		if (!isPrivileged(locals.user)) return fail(403, { error: 'אין הרשאה' });
		const fd = await request.formData();
		const kind = String(fd.get('kind') || '');
		const documentId = String(fd.get('documentId') || '');
		const status = String(fd.get('status') || '');
		if (!documentId || !VALID[kind]?.includes(status)) {
			return fail(400, { error: 'בקשה לא תקינה' });
		}
		// הכרטיס כפי שהיה לפני האישור — ממנו יודעים אם לעדכן את בעל העסק ב-SMS
		const before =
			kind === 'business' && status === 'approved'
				? await getBusinessAdmin(documentId).catch(() => null)
				: null;
		try {
			await setStatus(/** @type {any} */ (kind), documentId, status);
		} catch (e) {
			return fail(502, {
				error: 'העדכון נכשל: ' + (e instanceof Error ? e.message.slice(0, 140) : '')
			});
		}
		// אחרי אישור/דחיית ביקורת — חישוב-מחדש של דירוג העסק (הפרונט מחזיק את ה-documentId).
		if (kind === 'review') {
			await recomputeBusinessRating(String(fd.get('businessDocId') || ''));
		}
		// הבועה האדומה נגזרת ממטמון של דקה — מאפסים אותו כדי שהמספר ירד מיד
		invalidatePendingCounts();
		const notice = await notifyOwnerApproved(before);
		return { ok: true, kind, documentId, status, notice };
	},

	// "לפרסום": סימון שההזמנה הועתקה, או הסרה מהרשימה. העסק עצמו לא משתנה.
	promo: async ({ request, locals }) => {
		if (!isPrivileged(locals.user)) return fail(403, { error: 'אין הרשאה' });
		const fd = await request.formData();
		const documentId = String(fd.get('documentId') || '');
		if (!/^[a-z0-9]{10,40}$/i.test(documentId)) return fail(400, { error: 'בקשה לא תקינה' });
		try {
			await setConfigValueStrict(PROMO_KEY + documentId, {
				at: new Date().toISOString(),
				by: locals.user?.name || '',
				removed: fd.get('op') === 'remove'
			});
		} catch (e) {
			console.error('[promo] save failed:', documentId, e instanceof Error ? e.message : e);
			return fail(502, { error: 'הסימון לא נשמר. נסו שוב בעוד רגע.' });
		}
		return { ok: true };
	},

	// מחיקה לצמיתות — סופר-אדמין בלבד. אדמין רגיל "מסיר" דרך הקפאה/דחייה.
	deleteItem: async ({ request, locals }) => {
		if (!isSuperAdmin(locals.user)) {
			return fail(403, { error: 'מחיקה לצמיתות שמורה לסופר-אדמין' });
		}
		const fd = await request.formData();
		const kind = String(fd.get('kind') || '');
		const documentId = String(fd.get('documentId') || '');
		if (!documentId || !(kind in VALID)) return fail(400, { error: 'בקשה לא תקינה' });
		try {
			await deleteItem(/** @type {any} */ (kind), documentId);
		} catch (e) {
			return fail(502, {
				error: 'המחיקה נכשלה: ' + (e instanceof Error ? e.message.slice(0, 140) : '')
			});
		}
		invalidatePendingCounts();
		return { ok: true, deleted: true, kind, documentId };
	}
};
