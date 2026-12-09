// עמודות ה-string של idx-business ב-Strapi מוגבלות ל-255 תווים. ערך ארוך
// יותר לא נדחה בצורה מסודרת: מסד הנתונים נכשל ו-Strapi מחזיר 500, והעסק כולו
// לא נשמר בגלל שדה אחד (קישור וואטסאפ עם טקסט מודבק של 480 תווים הפיל כך הגשה).
//
// עסק שלם חשוב מקישור אחד, ולכן לא חוסמים: מתאימים את הערך לאורך המותר
// ושומרים את העסק.
//   • קישור: מחלצים ממנו את כתובת ה-URL עצמה (מי שהדביק הודעה שלמה), ואם היא
//     עדיין ארוכה — בלי פרמטרי השאילתה. אם גם זה ארוך מדי הקישור לא נשמר
//     והאדמינים מקבלים על כך הודעה.
//   • טקסט רגיל (שם, כתובת וכו'): נחתך ל-255.
// מחזיר רשימת שדות שנפל מהם משהו, כדי שמי שמאשר יידע.

export const STRING_MAX = 255;

/** @type {Record<string, string>} */
const LINK_LABELS = {
	website: 'אתר',
	whatsapp: 'וואטסאפ',
	facebook: 'פייסבוק',
	instagram: 'אינסטגרם',
	youtube: 'יוטיוב'
};
/** @type {Record<string, string>} */
const TEXT_LABELS = {
	name: 'שם העסק',
	category: 'קטגוריה',
	subcategory: 'תת-קטגוריה',
	contact_name: 'שם איש קשר',
	phone: 'טלפון',
	address: 'כתובת',
	city: 'עיר',
	neighborhood: 'שכונה',
	sales_area: 'אזור שירות'
};

/**
 * מתאים את הערכים לאורך שהמאגר מקבל. משנה את `values` במקום.
 * @param {Record<string, any>} values
 * @returns {string[]} תוויות השדות שהערך שלהם קוצר או הושמט
 */
export function fitLengths(values) {
	/** @type {string[]} */
	const changed = [];
	for (const [k, label] of Object.entries(LINK_LABELS)) {
		const v = String(values[k] ?? '');
		if (v.length <= STRING_MAX) continue;
		let url = v.match(/https?:\/\/\S+/)?.[0] ?? '';
		if (url.length > STRING_MAX) url = url.split(/[?#]/)[0];
		values[k] = url.length && url.length <= STRING_MAX ? url : '';
		changed.push(values[k] ? `${label} (קוצר)` : `${label} (לא נשמר — ארוך מדי)`);
	}
	for (const [k, label] of Object.entries(TEXT_LABELS)) {
		const v = String(values[k] ?? '');
		if (v.length <= STRING_MAX) continue;
		values[k] = v.slice(0, STRING_MAX);
		changed.push(`${label} (נחתך)`);
	}
	return changed;
}
