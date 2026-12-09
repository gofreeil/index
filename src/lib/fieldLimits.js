// עמודות ה-string של idx-business ב-Strapi מוגבלות ל-255 תווים. ערך ארוך
// יותר לא נדחה בצורה מסודרת: מסד הנתונים נכשל ו-Strapi מחזיר 500 גנרי, כך
// שהמגיש רואה רק "שמירת העסק נכשלה" בלי לדעת למה (קישור וואטסאפ עם טקסט
// מודבק של 480 תווים הפיל כך הגשה). לכן בודקים כאן לפני הכתיבה ומחזירים
// הודעה שאומרת איזה שדה ארוך מדי.

export const STRING_MAX = 255;

/** @type {Record<string, string>} */
const LABELS = {
	name: 'שם העסק',
	category: 'קטגוריה',
	subcategory: 'תת-קטגוריה',
	contact_name: 'שם איש קשר',
	phone: 'טלפון',
	website: 'אתר',
	whatsapp: 'קישור הוואטסאפ',
	facebook: 'קישור הפייסבוק',
	instagram: 'קישור האינסטגרם',
	youtube: 'קישור היוטיוב',
	address: 'כתובת',
	city: 'עיר',
	neighborhood: 'שכונה',
	sales_area: 'אזור שירות'
};

/**
 * @param {Record<string, any>} values
 * @param {Record<string, string>} errors מקבל את השגיאות (לא דורס שגיאה קיימת)
 */
export function addLengthErrors(values, errors) {
	for (const [k, label] of Object.entries(LABELS)) {
		const len = String(values[k] ?? '').length;
		if (len > STRING_MAX && !errors[k]) {
			errors[k] = `${label} ארוך מדי (${len} תווים, מותר עד ${STRING_MAX}). קצרו או הדביקו רק את הקישור.`;
		}
	}
}
