// ============================================================
// crmStore.js — נתוני "ניהול העסק" (/manage), לפי משתמש
//
// אותו דפוס כמו shareLogStore: פריט אחד לכל משתמש באוסף items המשותף,
// בקטגוריה פנימית __idx_crm. הבאקאנד חוסם קריאה וכתיבה של קטגוריות __idx_
// בלי API Token — אלה פרטים של לקוחות וספקים, ואין אליהם גישה של אחרים.
// ============================================================

import { env } from '$env/dynamic/private';
import { COLLECTIONS, MAX_PER_COLLECTION, cleanRecord } from '$lib/manage/schema.js';
import { assertWritable } from './viewAs.js';

const STRAPI_URL = (env.STRAPI_URL || 'https://api.gofreeil.com').replace(/\/$/, '');
const TOKEN = env.STRAPI_TOKEN || '';
const ENDPOINT = '/api/items';
const CATEGORY = '__idx_crm';

/** @typedef {Record<string, any[]>} CrmData */

/** @param {string} path @param {any} [init] */
async function api(path, init = {}) {
	assertWritable(init.method, path); // "התחבר כ…": בצפייה בשם אדם אחר שום כתיבה לא יוצאת (viewAs.js)
	const headers = /** @type {Record<string,string>} */ ({ ...(init.headers || {}) });
	if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
	if (init.body) headers['Content-Type'] = 'application/json';
	return fetch(`${STRAPI_URL}${path}`, { ...init, headers });
}

/** @param {any} raw @returns {CrmData} */
function normalize(raw) {
	/** @type {CrmData} */
	const out = {};
	for (const c of COLLECTIONS) {
		out[c] = (Array.isArray(raw?.[c]) ? raw[c] : [])
			.map((/** @type {any} */ r) => cleanRecord(c, r))
			.filter(Boolean);
	}
	return out;
}

/** זורק בכישלון — אסור להחזיר רשימה ריקה ואז לדרוס איתה את הקיים. */
async function loadItem(/** @type {string} */ userId) {
	const qs =
		`filters[category][$eq]=${CATEGORY}` +
		`&filters[label][$eq]=${encodeURIComponent(`idx-crm:${userId}`)}` +
		`&pagination[pageSize]=1`;
	const res = await api(`${ENDPOINT}?${qs}`);
	if (!res.ok) throw new Error(`crm GET → ${res.status}`);
	const data = await res.json();
	const item = data?.data?.[0];
	return { id: item?.documentId ?? null, data: normalize(item?.extra_fields) };
}

/** @param {string} userId */
export async function getCrm(userId) {
	return (await loadItem(userId)).data;
}

/**
 * מחיל שינוי על הנתונים השמורים: רשומות חדשות/ערוכות ומחיקות.
 * @param {string} userId
 * @param {{ upsert?: Record<string, any[]>, remove?: Record<string, string[]> }} change
 * @returns {Promise<{ data: CrmData, full: string[] }>} full = אוספים שהגיעו לתקרה
 */
export async function applyCrm(userId, change) {
	const cur = await loadItem(userId);
	const data = cur.data;
	/** @type {string[]} */
	const full = [];
	for (const c of COLLECTIONS) {
		const gone = new Set(Array.isArray(change.remove?.[c]) ? change.remove[c].map(String) : []);
		if (gone.size) data[c] = data[c].filter((r) => !gone.has(r.id));
		for (const raw of Array.isArray(change.upsert?.[c]) ? change.upsert[c] : []) {
			const rec = cleanRecord(c, raw);
			if (!rec) continue;
			const i = data[c].findIndex((r) => r.id === rec.id);
			if (i >= 0) data[c][i] = rec;
			else if (data[c].length < MAX_PER_COLLECTION) data[c].unshift(rec);
			else if (!full.includes(c)) full.push(c);
		}
	}
	const res = await api(cur.id ? `${ENDPOINT}/${encodeURIComponent(cur.id)}` : ENDPOINT, {
		method: cur.id ? 'PUT' : 'POST',
		body: JSON.stringify({
			data: cur.id
				? { extra_fields: data }
				: {
						label: `idx-crm:${userId}`,
						category: CATEGORY,
						description: '[SYSTEM] ניהול עסק — מדריך בעלי המקצוע',
						icon: '💼',
						extra_fields: data,
						status1: 'active',
						publishedAt: new Date().toISOString()
					}
		})
	});
	if (!res.ok) throw new Error(`crm save → ${res.status}`);
	return { data, full };
}

/** כל המשתמשים שיש להם נתונים — לתזכורות הבוקר. */
export async function allCrm() {
	/** @type {{userId: string, data: CrmData}[]} */
	const out = [];
	for (let page = 1; page <= 50; page++) {
		const res = await api(
			`${ENDPOINT}?filters[category][$eq]=${CATEGORY}&fields[0]=label&fields[1]=extra_fields` +
				`&pagination[page]=${page}&pagination[pageSize]=50`
		);
		if (!res.ok) throw new Error(`crm list → ${res.status}`);
		const data = await res.json();
		for (const item of data?.data ?? []) {
			const userId = String(item?.label ?? '').replace(/^idx-crm:/, '');
			if (userId) out.push({ userId, data: normalize(item?.extra_fields) });
		}
		if (page >= (data?.meta?.pagination?.pageCount ?? 1)) break;
	}
	return out;
}
