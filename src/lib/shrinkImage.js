// ============================================================
// הקטנה אוטומטית של תמונה לפני ההעלאה — בדפדפן, בלי לשאול את המשתמש.
//
// למה: טופס העסק נשלח בבקשה אחת עם הלוגו וכל תמונות העסק. תמונת טלפון
// שוקלת 4-8MB, והשרת (Vercel) חותך בקשה מעל ~4.5MB — בלי הודעה ברורה. כל
// קובץ שמעל היעד כאן מוקטן (רזולוציה, ואם צריך גם איכות) עד שהוא קטן מהיעד.
//
// מה לא נוגעים בו (עוברים כמו שהם): קבצים שכבר קטנים, GIF (אנימציה), SVG,
// ופורמט שהדפדפן לא יודע לפענח (למשל HEIC) — השרת ימשיך לטפל בהם כרגיל.
// ============================================================

/** יעד לכל קובץ. הלוגו + עד כמה תמונות עסק צריכים להיכנס יחד מתחת ל-4.5MB */
export const TARGET_BYTES = 700 * 1024;
const MAX_SIDES = [1800, 1400, 1100, 800, 600];
const QUALITIES = [0.86, 0.74, 0.62];

/**
 * @param {HTMLCanvasElement} canvas @param {string} type @param {number} [q]
 * @returns {Promise<Blob | null>}
 */
const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));

/** @param {File} file @returns {Promise<ImageBitmap | null>} */
async function decode(file) {
	try {
		return await createImageBitmap(file, { imageOrientation: 'from-image' });
	} catch {
		return null;
	}
}

/**
 * מחזיר קובץ קטן מהיעד, או את הקובץ המקורי אם אין מה/איך להקטין.
 * @param {File} file
 * @returns {Promise<File>}
 */
export async function shrinkImage(file) {
	if (typeof document === 'undefined') return file;
	if (!file.type.startsWith('image/')) return file;
	if (file.size <= TARGET_BYTES) return file;
	if (file.type === 'image/gif' || file.type === 'image/svg+xml') return file;

	const bmp = await decode(file);
	if (!bmp) return file;

	// PNG/WebP עלולים להכיל שקיפות (לוגו) — נשארים בפורמט שמחזיק אותה
	const keepsAlpha = file.type === 'image/png' || file.type === 'image/webp';
	/** @type {Blob | null} */
	let best = null;

	try {
		for (const side of MAX_SIDES) {
			const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
			const canvas = document.createElement('canvas');
			canvas.width = Math.max(1, Math.round(bmp.width * scale));
			canvas.height = Math.max(1, Math.round(bmp.height * scale));
			const ctx = canvas.getContext('2d');
			if (!ctx) return file;
			if (!keepsAlpha) {
				ctx.fillStyle = '#fff';
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);

			for (const q of QUALITIES) {
				const blob = await toBlob(canvas, keepsAlpha ? 'image/webp' : 'image/jpeg', q);
				if (!blob) continue;
				if (!best || blob.size < best.size) best = blob;
				if (blob.size <= TARGET_BYTES) return asFile(blob, file);
			}
			// דפדפן בלי קידוד WebP (סאפארי ישן) מחזיר PNG — מקטינים רק ברזולוציה
		}
	} finally {
		bmp.close?.();
	}
	// לא הגענו ליעד גם ברזולוציה הנמוכה — הכי קטן שיצא, אם הוא קטן מהמקור
	return best && best.size < file.size ? asFile(best, file) : file;
}

/** @param {Blob} blob @param {File} orig */
function asFile(blob, orig) {
	const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
	const base = orig.name.replace(/\.[^.]+$/, '') || 'image';
	return new File([blob], `${base}.${ext}`, { type: blob.type, lastModified: Date.now() });
}
