// ─────────────────────────────────────────────────────────────
// tourArrow.js — חץ גדול שנמשך על כל המסך ומצביע על יעד (כמו חץ מסומן ביד):
// קו מתעקל שמצויר מפינת המסך אל היעד, וראש חץ שנדלק בסוף. בלי תלות בדפדפן
// מעבר ל-SVG + Web Animations.
// ─────────────────────────────────────────────────────────────
const NS = 'http://www.w3.org/2000/svg';
const COLOR = '#facc15';

/**
 * @param {DOMRect} rect  היעד שעליו מצביעים
 * @param {{ name?: string, ms?: number }} [o]  name = view-transition-name (כשהחץ חי בתוך מעבר זום)
 * @returns {SVGSVGElement}
 */
export function flyArrow(rect, { name = '', ms = 900 } = {}) {
	const W = innerWidth;
	const H = innerHeight;
	// קצה החץ: בתחילת הכפתור (ימין ב-RTL), בגובה האמצע; מגיע מלמטה ונכנס אליו אופקית
	const dir = getComputedStyle(document.documentElement).direction === 'rtl' ? 1 : -1;
	const ex = dir === 1 ? rect.right - 4 : rect.left + 4;
	const ey = rect.top + rect.height / 2;
	const sx = Math.min(Math.max(16, ex + dir * 150), W - 16);
	const sy = Math.min(H - 20, ey + 190);
	const cx = Math.min(Math.max(16, ex + dir * 140), W - 16);
	const cy = ey;
	const ang = Math.atan2(ey - cy, ex - cx) * (180 / Math.PI);

	const svg = document.createElementNS(NS, 'svg');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('width', String(W));
	svg.setAttribute('height', String(H));
	Object.assign(svg.style, {
		position: 'fixed',
		inset: '0',
		zIndex: '2147',
		pointerEvents: 'none',
		overflow: 'visible',
		filter: 'drop-shadow(0 0 6px rgba(250,204,21,.95)) drop-shadow(0 0 16px rgba(250,204,21,.65))'
	});
	if (name) svg.style.setProperty('view-transition-name', name);

	const path = document.createElementNS(NS, 'path');
	path.setAttribute('d', `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`);
	path.setAttribute('fill', 'none');
	path.setAttribute('stroke', COLOR);
	path.setAttribute('stroke-width', '9');
	path.setAttribute('stroke-linecap', 'round');
	path.setAttribute('pathLength', '1');
	path.setAttribute('stroke-dasharray', '1');
	path.setAttribute('stroke-dashoffset', '1');

	const head = document.createElementNS(NS, 'path');
	head.setAttribute('d', 'M 0 0 L -26 -17 M 0 0 L -26 17');
	head.setAttribute('fill', 'none');
	head.setAttribute('stroke', COLOR);
	head.setAttribute('stroke-width', '9');
	head.setAttribute('stroke-linecap', 'round');
	head.setAttribute('stroke-linejoin', 'round');
	head.setAttribute('transform', `translate(${ex} ${ey}) rotate(${ang})`);
	head.style.opacity = '0';

	svg.append(path, head);
	document.body.append(svg);

	path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
		duration: ms,
		easing: 'cubic-bezier(.4,0,.2,1)',
		fill: 'forwards'
	});
	head.animate([{ opacity: 0 }, { opacity: 1 }], {
		duration: 180,
		delay: ms * 0.85,
		fill: 'forwards'
	});
	return svg;
}

/**
 * חץ שמחבר בין שני יעדים חיים ועוקב אחריהם בכל פריים — למשל מכפתור הפרופיל
 * שבכותרת אל ראש טבלה שנגללת אל המסך. הקצה נעצר בגבולות המסך, וראש החץ מצביע
 * לכיוון היעד גם כשהוא עוד מחוץ לתצוגה.
 * @param {() => DOMRect | null} getFrom
 * @param {() => DOMRect | null} getTo
 * @returns {{ update: (progress?: number) => void, remove: () => void }}
 */
export function linkArrow(getFrom, getTo) {
	const svg = document.createElementNS(NS, 'svg');
	svg.setAttribute('aria-hidden', 'true');
	Object.assign(svg.style, {
		position: 'fixed',
		inset: '0',
		width: '100vw',
		height: '100vh',
		zIndex: '2147',
		pointerEvents: 'none',
		overflow: 'visible',
		filter: 'drop-shadow(0 0 6px rgba(250,204,21,.95)) drop-shadow(0 0 16px rgba(250,204,21,.65))'
	});
	const path = document.createElementNS(NS, 'path');
	const head = document.createElementNS(NS, 'path');
	for (const el of [path, head]) {
		el.setAttribute('fill', 'none');
		el.setAttribute('stroke', COLOR);
		el.setAttribute('stroke-width', '9');
		el.setAttribute('stroke-linecap', 'round');
		el.setAttribute('stroke-linejoin', 'round');
	}
	head.setAttribute('d', 'M 0 0 L -26 -17 M 0 0 L -26 17');
	svg.append(path, head);
	document.body.append(svg);
	svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, fill: 'forwards' });

	/** אורך החץ בסוף התנועה: הזנב נחתך בהדרגה עד לכאן */
	const SHORT = 150;
	let done = 0;
	function update(progress = done) {
		done = progress;
		const a = getFrom();
		const b = getTo();
		if (!a || !b) return;
		const H = innerHeight;
		const sx = a.left + a.width / 2;
		const sy = a.bottom + 6;
		// הקצה נעצר לפני היעד, בצד שממנו החץ מגיע, ונכנס אליו אופקית — כך הוא
		// מצביע ישר על הכותרת ולא חולף מעליה
		const fromLeft = sx < b.left + b.width / 2;
		const ex = Math.min(Math.max(24, fromLeft ? b.left - 14 : b.right + 14), innerWidth - 24);
		const ey = Math.min(Math.max(sy + 20, b.top + b.height / 2), H - 30);
		const cx = Math.min(Math.max(8, fromLeft ? Math.min(sx, ex - 110) : Math.max(sx, ex + 110)), innerWidth - 8);
		const cy = ey;
		path.setAttribute('d', `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`);
		const ang = Math.atan2(ey - cy, ex - cx) * (180 / Math.PI);
		head.setAttribute('transform', `translate(${ex} ${ey}) rotate(${ang})`);
		const total = path.getTotalLength();
		const keep = total - Math.max(0, total - SHORT) * done;
		path.setAttribute('stroke-dasharray', `${keep} ${total}`);
		path.setAttribute('stroke-dashoffset', String(keep - total));
	}
	update();
	return { update, remove: () => svg.remove() };
}

/**
 * חיווי לחיצה על כפתור: הבהוב "שקיעה", אדווה צהובה ואצבע מקישה. נבנה מראש
 * (שקוף) כדי שיוכל להיות שכבה במעבר הזום, ומופעל ב-press(scale).
 * @param {HTMLElement} target @param {DOMRect} rect @param {string} name
 */
export function clickMark(target, rect, name) {
	const box = document.createElement('div');
	box.setAttribute('aria-hidden', 'true');
	Object.assign(box.style, {
		position: 'fixed',
		zIndex: '2148',
		pointerEvents: 'none',
		top: `${rect.top}px`,
		left: `${rect.left}px`,
		width: `${rect.width}px`,
		height: `${rect.height}px`
	});
	box.style.setProperty('view-transition-name', name);
	const flash = document.createElement('div');
	const ripple = document.createElement('div');
	const finger = document.createElement('div');
	Object.assign(flash.style, {
		position: 'absolute',
		inset: '0',
		opacity: '0',
		borderRadius: getComputedStyle(target).borderRadius,
		background: 'rgba(255,255,255,.38)',
		boxShadow: 'inset 0 4px 14px rgba(0,0,0,.65), 0 0 22px 6px rgba(250,204,21,.85)'
	});
	Object.assign(ripple.style, {
		position: 'absolute',
		left: `${rect.width / 2 - 30}px`,
		top: `${rect.height / 2 - 30}px`,
		width: '60px',
		height: '60px',
		opacity: '0',
		borderRadius: '50%',
		border: '4px solid #facc15'
	});
	finger.textContent = '👆';
	Object.assign(finger.style, {
		position: 'absolute',
		left: `${rect.width / 2 - 14}px`,
		top: `${rect.height / 2}px`,
		fontSize: '34px',
		lineHeight: '1',
		opacity: '0'
	});
	box.append(flash, ripple, finger);
	document.body.append(box);

	return {
		/** @param {number} s קנה המידה הנוכחי של הכפתור שבצילום */
		press(s = 1) {
			flash.animate(
				[
					{ opacity: 0, transform: `scale(${s})` },
					{ opacity: 1, transform: `scale(${s * 0.9})`, offset: 0.4 },
					{ opacity: 0.5, transform: `scale(${s})` }
				],
				{ duration: 380, fill: 'forwards' }
			);
			ripple.animate(
				[
					{ opacity: 1, transform: 'scale(.3)' },
					{ opacity: 0, transform: `scale(${s * 2.6})` }
				],
				{ duration: 450, delay: 120, easing: 'ease-out', fill: 'forwards' }
			);
			finger.animate(
				[
					{ opacity: 1, transform: 'translateY(16px) scale(1.15)' },
					{ opacity: 1, transform: 'translateY(0) scale(.85)', offset: 0.45 },
					{ opacity: 1, transform: 'translateY(8px) scale(1)' }
				],
				{ duration: 380, fill: 'forwards' }
			);
		},
		remove: () => box.remove()
	};
}
