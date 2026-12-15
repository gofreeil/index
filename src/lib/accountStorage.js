// ─────────────────────────────────────────────────────────────
// מפתח localStorage לכל חשבון — לנתונים במכשיר שמייצגים את המשתמש (יומן השליחות, הערות היומן).
// בזמן "צפה כ…" (עוגיית view_as_on: גולש מחובר או אורח) הנתונים נשמרים בנפרד, כך שהנתונים של
// המנהל/ת במכשיר לא מוצגים בצפייה ולא נדרסים בה. מעבר בין מצבים טוען את הדף מחדש, ולכן מספיק
// לחשב את המפתח בטעינה. החוזה: ~/.claude/patterns/view-as.md
// ─────────────────────────────────────────────────────────────

/** @param {string} base @returns {string} */
export function accountKey(base) {
	if (typeof document === 'undefined') return base;
	const m = /(?:^|;\s*)view_as_on=(member|guest)(?:;|$)/.exec(document.cookie);
	return m ? `${base}@view-${m[1]}` : base;
}
