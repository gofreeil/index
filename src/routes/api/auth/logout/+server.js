import { json } from '@sveltejs/kit';
import { clearSession } from '$lib/server/session';
import { markSignedOut } from '$lib/server/signedOut.js';

// ניתוק: מנקה את עוגיית ה-session (httpOnly).
export function POST({ cookies, url }) {
	clearSession(cookies);
	markSignedOut(cookies, url);
	return json({ success: true });
}
