// סרטון התדמית של עסק: קישור שבעל העסק הדביק → כתובת נגן מוטמע.
// נתמכים: חירות TV (tv.gofreeil.com) ויוטיוב, בכל הצורות שהם מפיצים
// (watch, youtu.be, shorts, live, embed, כולל זנבות ?si= / &t=).
// בדיקה עצמית: node src/lib/videoEmbed.test.mjs

export const TV_URL = 'https://tv.gofreeil.com';
/** "התוכן שלי" בחירות TV: שם מעלים סרטון ומבקשים "הוסף לשידורים החיים" */
export const TV_MY_VIDEOS = `${TV_URL}/mvideos`;

const TV_PATTERN = /tv\.gofreeil\.com\/(?:video|v|videoEmbed|vEmbed)\/(\d+)/i;
const YT_PATTERNS = [
	/youtube\.com\/watch\?[^\s]*v=([\w-]{6,})/i,
	/youtu\.be\/([\w-]{6,})/i,
	/youtube\.com\/(?:embed|shorts|live|v)\/([\w-]{6,})/i
];

/**
 * @param {unknown} url
 * @returns {{src: string, source: 'tv'|'youtube'} | null} null = אין סרטון שאפשר להטמיע
 */
export function videoEmbed(url) {
	const v = String(url ?? '').trim();
	const tv = v.match(TV_PATTERN);
	if (tv) return { src: `${TV_URL}/videoEmbed/${tv[1]}`, source: 'tv' };
	for (const p of YT_PATTERNS) {
		const m = v.match(p);
		if (m) return { src: `https://www.youtube.com/embed/${m[1]}`, source: 'youtube' };
	}
	return null;
}
