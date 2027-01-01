// בדיקה עצמית של השורה החכמה: node src/lib/manage/smart.test.mjs
import assert from 'node:assert/strict';
import { parseSmart, addDays } from './smart.js';

const T = '2027-01-01'; // יום שישי
const p = (/** @type {string} */ s, /** @type {string[]} */ names = []) => parseSmart(s, T, names);

assert.equal(addDays(T, 31), '2027-02-01');
assert.equal(p('   '), null);

let r = p('דני כהן 050-1234567 רוצה הצעה למזגן לחזור מחר');
assert.equal(r?.collection, 'clients');
assert.equal(r?.preset.name, 'דני כהן');
assert.equal(r?.preset.phone.replace(/\D/g, ''), '0501234567');
assert.equal(r?.preset.followUp, '2027-01-02');
assert.match(r?.preset.notes, /מזגן/);

r = p('0541112233 יוסי');
assert.equal(r?.preset.name, 'יוסי');

r = p('שילמתי 350 דלק');
assert.deepEqual(
	[r?.collection, r?.preset.kind, r?.preset.amount, r?.preset.title, r?.preset.status],
	['money', 'הוצאה', 350, 'דלק', 'שולם']
);

r = p('קיבלתי 1,200 ₪ ממשה לוי על תיקון', ['משה לוי']);
assert.deepEqual([r?.preset.kind, r?.preset.amount, r?.preset.party], ['הכנסה', 1200, 'משה לוי']);

r = p('רונית חייבת לי 800 עד 15.1');
assert.deepEqual(
	[r?.preset.kind, r?.preset.status, r?.preset.due, r?.preset.amount],
	['הכנסה', 'טרם שולם', '2027-01-15', 800]
);

r = p('פגישה עם רואה חשבון ביום שני ב-10');
assert.deepEqual(
	[r?.collection, r?.preset.title, r?.preset.due, r?.preset.time],
	['tasks', 'פגישה עם רואה חשבון', '2027-01-04', '10:00']
);

r = p('להזמין 20 ברגים דחוף');
assert.deepEqual([r?.collection, r?.preset.priority, r?.preset.due], ['tasks', 'דחופה', '']);

r = p('להתקשר לספק ב-4');
assert.deepEqual([r?.preset.time, r?.preset.due], ['16:00', T]);

console.log('smart.js ok');
