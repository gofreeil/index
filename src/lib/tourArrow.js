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
export function flyArrow(rect, { name = '', ms = 1100 } = {}) {
	const W = innerWidth;
	const H = innerHeight;
	// קצה החץ: מתחת ליעד, מרכזו; ההתחלה: צד המסך הרחוק יותר, נמוך
	const ex = Math.min(Math.max(24, rect.left + rect.width / 2), W - 24);
	const ey = Math.min(rect.bottom + 8, H - 30);
	const fromRight = ex < W / 2;
	const sx = Math.min(Math.max(16, ex + (fromRight ? 1 : -1) * 240), W - 16);
	const sy = Math.min(H - 20, ey + 200);
	// נקודת בקרה: מעל ההתחלה, כך שהקו מתעקל ונכנס ליעד מלמטה
	const cx = sx + (ex - sx) * 0.15;
	const cy = ey + (sy - ey) * 0.3;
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
 * @returns {{ update: () => void, remove: () => void }}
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

	function update() {
		const a = getFrom();
		const b = getTo();
		if (!a || !b) return;
		const H = innerHeight;
		const sx = a.left + a.width / 2;
		const sy = a.bottom + 6;
		const ex = Math.min(Math.max(24, b.left + b.width / 2), innerWidth - 24);
		const ey = Math.min(Math.max(sy + 40, b.top - 10), H - 30);
		const cx = sx;
		const cy = sy + (ey - sy) * 0.6;
		path.setAttribute('d', `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`);
		const ang = Math.atan2(ey - cy, ex - cx) * (180 / Math.PI);
		head.setAttribute('transform', `translate(${ex} ${ey}) rotate(${ang})`);
	}
	update();
	return { update, remove: () => svg.remove() };
}
