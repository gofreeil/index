import { json } from '@sveltejs/kit';
import { clearSession } from '$lib/server/session';
import { markSignedOut } from '$lib/server/signedOut.js';
import { setViewAs } from '$lib/server/viewAs.js';

// ניתוק: מנקה את עוגיית ה-session (httpOnly).
export function POST({ cookies, url }) {
	clearSession(cookies);
	markSignedOut(cookies, url);
	// "התחבר כ…" נמשך עד ההתנתקות — אחרי כניסה מחדש רואים את התצוגה האמיתית
	setViewAs(cookies, null);
	return json({ success: true });
}
