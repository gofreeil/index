// העלאת סרטון עסק מהדפדפן ישר לחירות TV, בחלקים, עם המשך אחרי ניתוק.
// onProgress מקבל בכל שלב משפט מוכן להצגה ליד הכפתור.
// בדיקה עצמית: node src/lib/tvUploadClient.test.mjs

export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
const CHUNK = 4 * 1024 * 1024;
const RETRIES = 6;

/** @param {number} b */
const mb = (b) => (b / 1048576).toFixed(b < 10485760 ? 1 : 0);

/** @param {File|Blob & {type?: string, name?: string}} file @returns {string} '' = אפשר להעלות */
export function videoFileProblem(file) {
	const name = String(/** @type {any} */ (file).name ?? '');
	if (!String(file.type).startsWith('video/') && !/\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(name))
		return 'הקובץ שנבחר אינו סרטון. בחרו קובץ וידאו (MP4 או MOV).';
	if (file.size > MAX_VIDEO_BYTES)
		return `הסרטון שוקל ${mb(file.size)}MB, והמקסימום הוא ${mb(MAX_VIDEO_BYTES)}MB. קצרו אותו או צלמו באיכות נמוכה יותר.`;
	if (file.size < 1000) return 'הקובץ ריק. בחרו סרטון אחר.';
	return '';
}

/**
 * @param {Blob} file
 * @param {{ticket: string, endpoint: string}} t
 * @param {(text: string) => void} onProgress
 * @param {{fetch?: typeof fetch, wait?: (ms: number) => Promise<void>}} [deps]
 * @returns {Promise<{url: string, videos_id: number}>} זורק Error עם הודעה בעברית למשתמש
 */
export async function uploadVideo(file, t, onProgress, deps = {}) {
	const doFetch = deps.fetch ?? fetch;
	const wait = deps.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
	const url = (/** @type {string} */ a, extra = '') =>
		`${t.endpoint}?a=${a}&t=${encodeURIComponent(t.ticket)}${extra}`;
	/** @param {string} a @param {RequestInit} [init] @param {string} [extra] */
	const call = async (a, init, extra) => {
		const res = await doFetch(url(a, extra), init);
		const out = await res.json().catch(() => null);
		if (!out) throw new Error('net');
		return out;
	};

	let offset = 0;
	let fails = 0;
	while (offset < file.size) {
		onProgress(
			`מעלה… ${mb(offset)}MB מתוך ${mb(file.size)}MB (${Math.floor((offset / file.size) * 100)}%)`
		);
		try {
			const out = await call(
				'chunk',
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/octet-stream' },
					body: file.slice(offset, offset + CHUNK)
				},
				`&o=${offset}`
			);
			if (!out.ok && !out.resume) throw new Error(out.msg || 'השרת דחה את הסרטון.');
			offset = Number(out.size) || 0; // השרת קובע מאיפה ממשיכים
			fails = 0;
		} catch (e) {
			if (e instanceof Error && e.message !== 'net' && !(e instanceof TypeError)) throw e;
			if (++fails > RETRIES)
				throw new Error(
					`החיבור נפל ב-${mb(offset)}MB מתוך ${mb(file.size)}MB. מה שעלה נשמר: בדקו את האינטרנט ולחצו "נסו שוב".`
				);
			const sec = Math.min(30, 2 ** fails);
			onProgress(`החיבור נפל. מנסה שוב בעוד ${sec} שניות (ניסיון ${fails} מתוך ${RETRIES})…`);
			await wait(sec * 1000);
			const s = await call('size').catch(() => null);
			if (s?.ok) offset = Number(s.size) || 0;
			else if (s?.expired) throw new Error(s.msg);
		}
	}

	onProgress('הסרטון עלה. שולח לעיבוד בחירות TV…');
	const done = await call('finish', { method: 'POST' }).catch(() => null);
	if (!done?.ok || !done.url)
		throw new Error(
			done?.msg || 'הסרטון עלה, אבל חירות TV לא אישרה אותו. לחצו "נסו שוב" בעוד דקה.'
		);
	return { url: done.url, videos_id: done.videos_id };
}
