import { getUserRaw } from '$lib/server/strapi';
import { myAvatarResponse } from '$lib/server/userAvatar.js';

/**
 * GET /api/me/avatar — תמונת פרופיל שהועלתה ידנית של המשתמש המחובר (ראה userAvatar.js).
 * לפי הזהות שה-hook כבר אימת (locals.user), ולא מה-JWT שבעוגייה: ב"צפה כ…" הזהות היא של
 * "גולש מחובר" (או אין זהות), והעוגייה של המנהל/ת (lib/server/viewAs.js).
 */
export async function GET({ locals }) {
	const me = locals.user ? await getUserRaw(locals.user.id).catch(() => null) : null;
	return myAvatarResponse(me?.avatar_url);
}
