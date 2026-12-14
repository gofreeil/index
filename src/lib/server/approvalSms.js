// ============================================================
// approvalSms.js — SMS לבעל העסק כשהכרטיס שלו מאושר
//
// המגיש רואה "ממתין לאישור" ואין לו דרך לדעת שאושר. ההודעה יוצאת פעם אחת,
// במעבר מ"ממתין"/"נדחה" ל"מאושר" (לא בשחזור כרטיס מוקפא), לנייד שבכרטיס.
// ============================================================

import { sendSms } from './sms.js';

const SITE = 'https://index.gofreeil.com';

/**
 * שולח את הודעת האישור אם המעבר מצדיק אותה. לא זורק: כשל SMS לא מבטל אישור.
 * @param {any} biz הכרטיס כפי שהיה לפני העדכון
 * @returns {Promise<{ok: boolean, text: string} | null>} מה להציג לאדמין; null = אין מה לשלוח
 */
export async function notifyOwnerApproved(biz) {
	if (!biz || !['pending', 'rejected'].includes(biz.status || 'pending')) return null;
	const phone = String(biz.phone ?? '');
	const message =
		`שלום ${biz.contact_name || ''}, הכרטיס "${biz.name}" אושר ומופיע באתר:\n` +
		`${SITE}/business/${biz.documentId}\n` +
		`אתם רשאים תמיד לערוך אותו, להוסיף לו תמונות ואף וידאו (בהתחברות לאתר).\n` +
		`מומלץ גם לנהל דרך האתר את ניהול הלקוחות שלכם:\n` +
		`${SITE}/profile`;
	const sent = await sendSms({ phone, name: biz.contact_name || '', message });
	if (sent.ok) return { ok: true, text: `נשלח SMS על האישור אל ${phone}` };
	console.error('[approvalSms] failed:', biz.documentId, sent.error);
	return {
		ok: false,
		text: `הכרטיס אושר, אבל ה-SMS לבעל העסק לא נשלח (${sent.error}). עדכנו אותו ידנית: ${phone || 'אין טלפון'}`
	};
}
