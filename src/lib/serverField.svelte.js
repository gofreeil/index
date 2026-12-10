// ערך שמגיע מהשרת לשדה טופס, ל-`bind:value` — במקום `value={…}`.
//
// למה לא `value={x}`: ב-Svelte 5, `<input value={x}>` (בלי `bind:`) בדף שעבר SSR מאבד
// בהידרציה את מטמון הערך, וכל הרצה של אפקט התבנית (שמירה, תמונה שנבחרה, תגית) כותבת את
// x חזרה לשדה — ומוחקת את מה שהמשתמש הקליד.
// למה לא `defaultValue`: Svelte לפני 5.57 לא מרנדר אותו ב-SSR — השדה מגיע ריק מהשרת.
//
// שני שלבים: ערך שרת שלא השתנה (גם כשהאובייקט חדש אחרי invalidateAll) לא דורס הקלדה;
// ערך שרת שהשתנה (נשמר, נורמל) מוצג. `key` (למשל מזהה העסק): מעבר לרשומה אחרת מאפס
// גם שדה שבמקרה שווה בשתיהן. בטופס עם `use:enhance` — `update({ reset: false })`, כי
// `form.reset()` מרוקן שדה קשור.

/**
 * @param {() => string} get
 * @param {() => unknown} [key]
 */
export function serverField(get, key = () => '') {
	const fromServer = $derived(get());
	const owner = $derived(key());
	let current = $derived.by(() => {
		void owner;
		return fromServer;
	});
	return {
		get value() {
			return current;
		},
		set value(v) {
			current = v;
		}
	};
}
