// CSV לאקסל: ייצוא עם BOM (אחרת העברית יוצאת ג'יבריש) וייבוא סלחני.

/** @param {unknown} v — תא שמתחיל בתו נוסחה מקבל גרש, כדי שאקסל לא יריץ אותו */
const cell = (v) => {
	let s = String(v ?? '');
	if (/^[=+@\t\r]/.test(s)) s = `'${s}`;
	return `"${s.replace(/"/g, '""')}"`;
};

/** @param {unknown[][]} rows */
export const toCsv = (rows) => '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');

/** @param {string} text @returns {string[][]} מזהה לבד פסיק / נקודה-פסיק / טאב */
export function parseCsv(text) {
	const s = text.replace(/^﻿/, '');
	const head = s.split(/\r?\n/)[0] ?? '';
	const sep = head.includes('\t')
		? '\t'
		: head.split(';').length > head.split(',').length
			? ';'
			: ',';
	/** @type {string[][]} */
	const rows = [];
	let row = [''];
	let quoted = false;
	for (let i = 0; i < s.length; i++) {
		const ch = s[i];
		if (quoted) {
			if (ch === '"' && s[i + 1] === '"') row[row.length - 1] += s[++i];
			else if (ch === '"') quoted = false;
			else row[row.length - 1] += ch;
		} else if (ch === '"' && row[row.length - 1] === '') quoted = true;
		else if (ch === sep) row.push('');
		else if (ch === '\n') {
			rows.push(row);
			row = [''];
		} else if (ch !== '\r') row[row.length - 1] += ch;
	}
	rows.push(row);
	return rows.filter((r) => r.some((c) => c.trim()));
}

/** @param {string} name @param {string} content @param {string} [type] */
export function download(name, content, type = 'text/csv;charset=utf-8') {
	const url = URL.createObjectURL(new Blob([content], { type }));
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
