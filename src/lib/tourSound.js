// ─────────────────────────────────────────────────────────────
// tourSound.js — צלילים עדינים לסיור "שיתוף חכם → האזור האישי → למי שלחתי".
// נוצרים ב-WebAudio (בלי קבצים), שקטים וקצרים: חץ (whoosh), קליק, ו"דינג" רך.
// נכשל בשקט אם אין אודיו / הדפדפן חסם (אין לחיצה קודמת).
// ─────────────────────────────────────────────────────────────

/** @type {AudioContext | null} */
let ctx = null;
const VOL = 0.07; // שקט בכוונה

function ac() {
	try {
		if (!ctx) {
			const C = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
			if (!C) return null;
			ctx = new C();
		}
		if (ctx.state === 'suspended') void ctx.resume();
		return ctx;
	} catch {
		return null;
	}
}

/** חץ: רעש מסונן שעולה בתדר, כמו "שוּוּש" קצר */
export function playArrow(ms = 700) {
	const c = ac();
	if (!c) return;
	try {
		const len = Math.floor(c.sampleRate * (ms / 1000));
		const buf = c.createBuffer(1, len, c.sampleRate);
		const d = buf.getChannelData(0);
		for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
		const src = c.createBufferSource();
		src.buffer = buf;
		const f = c.createBiquadFilter();
		f.type = 'bandpass';
		f.Q.value = 2;
		const t = c.currentTime;
		f.frequency.setValueAtTime(500, t);
		f.frequency.exponentialRampToValueAtTime(2600, t + ms / 1000);
		const g = c.createGain();
		g.gain.setValueAtTime(0.0001, t);
		g.gain.exponentialRampToValueAtTime(VOL, t + ms / 2000);
		g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
		src.connect(f).connect(g).connect(c.destination);
		src.start(t);
	} catch {
		/* אודיו לא זמין */
	}
}

/** קליק קצר ויבש */
export function playClick() {
	const c = ac();
	if (!c) return;
	try {
		const t = c.currentTime;
		const o = c.createOscillator();
		o.type = 'square';
		o.frequency.setValueAtTime(1400, t);
		o.frequency.exponentialRampToValueAtTime(500, t + 0.05);
		const g = c.createGain();
		g.gain.setValueAtTime(VOL * 0.8, t);
		g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
		o.connect(g).connect(c.destination);
		o.start(t);
		o.stop(t + 0.08);
	} catch {
		/* אודיו לא זמין */
	}
}

/** "דינג" קצר ונעים: שני צלילים עולים */
export function playDing() {
	const c = ac();
	if (!c) return;
	try {
		const t = c.currentTime;
		[880, 1318.5].forEach((freq, i) => {
			const o = c.createOscillator();
			o.type = 'sine';
			o.frequency.value = freq;
			const g = c.createGain();
			const s = t + i * 0.11;
			g.gain.setValueAtTime(0.0001, s);
			g.gain.exponentialRampToValueAtTime(VOL * 1.2, s + 0.015);
			g.gain.exponentialRampToValueAtTime(0.0001, s + 0.45);
			o.connect(g).connect(c.destination);
			o.start(s);
			o.stop(s + 0.5);
		});
	} catch {
		/* אודיו לא זמין */
	}
}
