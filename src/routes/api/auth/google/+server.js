import { json } from '@sveltejs/kit';
import { OAuth2Client } from 'google-auth-library';
import * as publicVars from '$env/static/public';
import { strapiGoogleUpsert } from '$lib/server/strapi';
import { setSession } from '$lib/server/session';

const PUBLIC_GOOGLE_CLIENT_ID = publicVars['PUBLIC_GOOGLE_CLIENT_ID'] || '';
const client = new OAuth2Client(PUBLIC_GOOGLE_CLIENT_ID);

/**
 * "חשבון Google אחר" (בוחר החשבונות): מגיע access token ולא ID token. מוודאים מול
 * Google שהטוקן הונפק לאפליקציה שלנו (aud), ורק אז לוקחים ממנו את האימייל.
 * @param {string} token
 */
async function payloadFromAccessToken(token) {
	const res = await fetch(
		`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(String(token))}`,
		{ signal: AbortSignal.timeout(8000) }
	);
	if (!res.ok) return null;
	const info = await res.json().catch(() => null);
	if (!info?.email || (info.aud !== PUBLIC_GOOGLE_CLIENT_ID && info.azp !== PUBLIC_GOOGLE_CLIENT_ID)) return null;
	return { email: info.email, email_verified: info.email_verified === 'true' || info.email_verified === true, name: '' };
}

// התחברות Google → JWT אמיתי ב-Strapi המשותף (בלי סיסמה דטרמיניסטית).
// ה-ID token מאומת (חתימה + audience), ואז מונפק JWT דרך strapiGoogleUpsert
// (issue-jwt / הרשמה בסיסמה אקראית). ה-JWT נשמר ב-cookie httpOnly.
export async function POST({ request, cookies, url }) {
	try {
		const { credential, accessToken } = await request.json();

		const payload = accessToken
			? await payloadFromAccessToken(accessToken)
			: (await client.verifyIdToken({ idToken: credential, audience: PUBLIC_GOOGLE_CLIENT_ID })).getPayload();

		if (!payload || !payload.email) {
			return json({ success: false, error: 'Google לא אישר את ההתחברות — נסו שוב' }, { status: 400 });
		}

		const email = String(payload.email).trim().toLowerCase();
		const name = payload.name || email.split('@')[0];

		const result = await strapiGoogleUpsert(email, name, {
			emailVerified: payload.email_verified === true
		});
		if ('error' in result) {
			// הסבר לפי הסיבה האמיתית — "השרת לא הגיב" על חשבון חסום/לא מאושר שולח
			// את המשתמש לנסות שוב ושוב לחינם.
			const error =
				result.error === 'blocked'
					? 'החשבון עם האימייל הזה חסום ברשת. כתבו לנו (קישור "צור קשר" בתחתית העמוד) ונבדוק.'
					: result.error === 'unconfirmed'
						? 'Google לא אישר שהאימייל הזה מאומת, ולכן לא יכולנו לחבר אותו. התחברו עם אימייל וסיסמה, או עם חשבון Google אחר.'
						: 'ההתחברות עם Google לא הושלמה בגלל תקלה אצלנו — נסו שוב בעוד דקה. אם זה חוזר, התחברו עם אימייל וסיסמה.';
			return json(
				{ success: false, error },
				{ status: result.error === 'server' ? 503 : 403 }
			);
		}
		setSession(cookies, result.jwt, url);
		return json({ success: true, user: result.user });
	} catch (error) {
		console.error('Google Auth API Error:', error);
		return json(
			{ success: false, error: 'ההתחברות נכשלה בגלל תקלה אצלנו — נסו שוב בעוד דקה' },
			{ status: 500 }
		);
	}
}
