// node src/lib/tvUploadClient.test.mjs
import assert from 'node:assert/strict';
import { uploadVideo, videoFileProblem, MAX_VIDEO_BYTES } from './tvUploadClient.js';

assert.equal(
	videoFileProblem(new File([new Uint8Array(2000)], 'a.mp4', { type: 'video/mp4' })),
	''
);
assert.equal(videoFileProblem(new File([new Uint8Array(2000)], 'IMG_1.MOV', { type: '' })), '');
assert.match(
	videoFileProblem(new File([new Uint8Array(2000)], 'a.pdf', { type: 'application/pdf' })),
	/אינו סרטון/
);
assert.match(
	videoFileProblem({ size: MAX_VIDEO_BYTES + 1, type: 'video/mp4', name: 'a.mp4' }),
	/המקסימום/
);

// שרת מדומה: שומר חלקים, נופל פעם אחת באמצע, ופעם אחת מקבל חלק אבל התשובה אובדת
const file = new Blob([new Uint8Array(9 * 1024 * 1024)]);
let stored = 0;
let calls = 0;
const lines = [];
const fake = async (/** @type {string} */ u, /** @type {any} */ init) => {
	const q = new URL(u).searchParams;
	const reply = (/** @type {any} */ o) => ({ json: async () => o });
	if (q.get('a') === 'size') return reply({ ok: true, size: stored });
	if (q.get('a') === 'finish')
		return reply({ ok: true, videos_id: 77, url: 'https://tv.gofreeil.com/video/77' });
	calls++;
	if (calls === 2) throw new TypeError('Failed to fetch');
	if (Number(q.get('o')) !== stored) return reply({ ok: false, resume: true, size: stored });
	stored += init.body.size;
	if (calls === 3) throw new TypeError('reply lost'); // נשמר בשרת, הדפדפן לא יודע
	return reply({ ok: true, size: stored });
};
const out = await uploadVideo(
	file,
	{ ticket: 'T', endpoint: 'https://tv.test/biz-upload.php' },
	(t) => lines.push(t),
	{
		fetch: /** @type {any} */ (fake),
		wait: async () => {}
	}
);
assert.equal(out.url, 'https://tv.gofreeil.com/video/77');
assert.equal(stored, file.size, 'every byte arrived exactly once');
assert.ok(
	lines.some((l) => l.includes('מנסה שוב')),
	'the user is told about the retry'
);
assert.ok(
	lines.some((l) => /מתוך 9\.0MB/.test(l)),
	'progress in numbers'
);

// השרת דוחה (למשל גדול מדי): ההודעה שלו מגיעה למשתמש, בלי ניסיונות חוזרים
await assert.rejects(
	uploadVideo(file, { ticket: 'T', endpoint: 'https://tv.test/x' }, () => {}, {
		fetch: /** @type {any} */ (
			async () => ({ json: async () => ({ ok: false, msg: 'גדול מדי' }) })
		),
		wait: async () => {}
	}),
	/גדול מדי/
);
// רשת מתה: עוצרים אחרי מספר ניסיונות עם הסבר
await assert.rejects(
	uploadVideo(file, { ticket: 'T', endpoint: 'https://tv.test/x' }, () => {}, {
		fetch: /** @type {any} */ (
			async () => {
				throw new TypeError('offline');
			}
		),
		wait: async () => {}
	}),
	/החיבור נפל/
);
console.log('tvUploadClient.js ok');
