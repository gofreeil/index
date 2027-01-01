// ============================================================
// tvUpload.js — "כרטיס" חתום להעלאת סרטון עסק ישר לחירות TV.
//
// הקובץ עצמו לא עובר דרכנו (Vercel מגביל גוף בקשה ל-4.5MB): הדפדפן של בעל
// העסק מעלה אותו בחלקים ל-tv.gofreeil.com, והכרטיס הוא ההרשאה שלו שם.
// אותו מבנה בצד ה-TV: plugin/BasicEdit/BizUpload.php (readTicket).
// הסוד המשותף: TV_UPLOAD_SECRET (Vercel) = config.json בשרת ה-TV.
// ============================================================

import { createHmac, randomBytes } from 'node:crypto';
import { env } from '$env/dynamic/private';

const TTL = 2 * 60 * 60; // שעתיים: מספיק לסרטון גדול בחיבור איטי

/**
 * @param {{biz: string, name: string, air: boolean}} o
 * @param {string} [secret] @param {number} [now] שניות
 * @returns {string|null} null = אין סוד מוגדר, ההעלאה כבויה
 */
export function makeTicket(o, secret = env.TV_UPLOAD_SECRET || '', now = Date.now() / 1000) {
	if (secret.length < 32) return null;
	const payload = Buffer.from(
		JSON.stringify({
			id: randomBytes(8).toString('hex'),
			biz: String(o.biz).slice(0, 40),
			name: String(o.name).slice(0, 100),
			air: o.air ? 1 : 0,
			exp: Math.floor(now) + TTL
		})
	).toString('base64url');
	return `${payload}.${createHmac('sha256', secret).update(payload).digest('hex')}`;
}
