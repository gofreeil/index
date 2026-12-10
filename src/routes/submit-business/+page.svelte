<script>
	import Seo from '$lib/components/Seo.svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { onMount, tick } from 'svelte';
	import { CATEGORIES, parseExtraCategories } from '$lib/categories.js';
	import { MAX_BRANCHES, parseBranches } from '$lib/branches.js';
	import { LINK_FIELDS } from '$lib/socialLinks.js';
	import ExtraCategoriesField from '$lib/components/ExtraCategoriesField.svelte';
	import ImageDropField from '$lib/components/ImageDropField.svelte';
	import NoImageNotice from '$lib/components/NoImageNotice.svelte';
	import { MAX_CERTIFICATES } from '$lib/certificates.js';
	import ImageFitEditor from '$lib/components/ImageFitEditor.svelte';
	import TagsField from '$lib/components/TagsField.svelte';
	import TermsConsent from '$lib/components/TermsConsent.svelte';
	import { parseTags } from '$lib/tags.js';
	import { suggestTags } from '$lib/tagSuggest.js';
	import {
		parseFit,
		parseFitList,
		parseLogoShape,
		parseMainIndex,
		DEFAULT_FIT,
		MAX_BANNERS
	} from '$lib/mediaFit.js';
	import { formDraft, clearDraft, resumeDraft } from '$lib/formDraft';
	import { recallCategory } from '$lib/lastCategory.js';
	import { TERMS_FIELD } from '$lib/terms.js';

	/** @type {{ data: any, form: any }} */
	let { data, form } = $props();

	// הרשימה מהשרת כוללת את דריסות הסופר-אדמין (שמות וקטגוריות שנוספו);
	// הרשימה הסטטית היא רשת ביטחון אם הטעינה לא החזירה כלום
	const categoryOptions = $derived(
		Array.isArray(data?.categoryOptions) && data.categoryOptions.length
			? data.categoryOptions
			: CATEGORIES.map((c) => ({ value: c, label: c }))
	);

	let submitting = $state(false);
	/** שמות קצרים לשדות החובה, להודעה ליד הכפתור (התוויות בטופס ארוכות) */
	const REQUIRED_LABELS = /** @type {Record<string,string>} */ ({
		name: 'שם העסק',
		category: 'קטגוריה',
		unique_content: 'תיאור מורחב',
		discount: 'ההטבה לחברי הקהילה',
		[TERMS_FIELD]: 'אישור תנאי הקהילה',
		contact_name: 'שם איש קשר',
		phone: 'טלפון',
		email: 'אימייל',
		address: 'כתובת מלאה'
	});
	/** גולל אל תיבת אישור התנאים ומהבהב אותה, כדי שהמשתמש יסמן אותה */
	function flashTerms() {
		const box = /** @type {HTMLInputElement | null} */ (
			formEl?.querySelector(`input[name="${TERMS_FIELD}"]`) ?? null
		);
		const row = box?.closest('label');
		if (!box || !row) return;
		row.scrollIntoView({ block: 'center', behavior: 'smooth' });
		row.classList.remove('terms-blink');
		void row.offsetWidth; // מאפס את האנימציה אם כבר רצה
		row.classList.add('terms-blink');
		setTimeout(() => row.classList.remove('terms-blink'), 3200);
	}
	let netError = $state('');
	/** שדות חובה ריקים — נבדקים בדפדפן ומוצגים ליד הכפתור (בלי בועת הדפדפן) */
	let missing = $state(/** @type {string[]} */ ([]));
	let renderedAt = $state(0);
	onMount(() => (renderedAt = Date.now()));

	// טיוטה אוטומטית — טופס ארוך; יציאה לדף אחר או רענון לא ימחקו אותו.
	// חותמת הזמן וה-honeypot לא נשמרים: הם בדיקת אנטי-ספאם של השליחה הנוכחית.
	// גם אישור התנאים אינו נשמר — הוא התחייבות, ונעשה בכל שליחה מחדש.
	const DRAFT_KEY = 'index-submit-business';
	const DRAFT_EXCLUDE = ['form_rendered_at', 'company_website', TERMS_FIELD];
	let draftRestored = $state(false);
	/** @type {HTMLFormElement | null} */
	let formEl = $state(null);

	function discardDraft() {
		clearDraft(DRAFT_KEY);
		resumeDraft(DRAFT_KEY);
		formEl?.reset();
		draftRestored = false;
	}

	// ערכים חוזרים אחרי כישלון ולידציה (כדי לא לאבד מילוי)
	const v = $derived(form?.values ?? {});

	// "כבר ממתין מאז …" — מועד ההגשה המקורית בעברית; ריק אם חסר או לא תקין
	const formSentAt = $derived.by(() => {
		const d = new Date(String(form?.submittedAt ?? ''));
		if (!form?.submittedAt || Number.isNaN(d.getTime())) return '';
		return d.toLocaleString('he-IL', {
			day: 'numeric',
			month: 'numeric',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	});
	const errors = $derived(form?.errors ?? {});
	/** הפרטים כבר קיימים באתר — ראו twinInfo ב-+page.server.js */
	const twin = $derived(form?.twin ?? null);

	/** "8/2026" — החודש הראשון בנתוני הצפיות (YYYYMM). @param {string} ym */
	function sinceLabel(ym) {
		const m = Number(ym.slice(4, 6));
		const y = ym.slice(0, 4);
		return m >= 1 && m <= 12 && /^\d{4}$/.test(y) ? `${m}/${y}` : '';
	}

	/* ── התחום שהגיע מדף הבית ──
	   מי שגלש בתוך תחום במסילה ולחץ "הוסף עסק" מצפה שהטופס כבר ידע איפה הוא
	   היה — הוא בחר את התחום כבר בקליק הקודם, וחיפוש חוזר שלו ברשימה הוא
	   בקשה לעשות פעמיים את אותו דבר. שני מקורות, לפי סדר עדיפות:

	     1. ‎?category=…‎ בשאילתה — הקיצור "יש לכם עסק בתחום הזה?" שבתוך התחום.
	     2. sessionStorage (ראו $lib/lastCategory) — התחום האחרון שנפתח במסילה.
	        זו הדלת של כפתור "הוסף עסק" הקבוע שבכותרת: קישור סטטי בלייאאוט
	        שאינו יודע איזה תחום פתוח בדף, ולכן דף הבית רושם את הבחירה בצד
	        והטופס קורא אותה כאן. נקרא ב-onMount — הדפדפן בלבד מכיר אותו.

	   מתקבל רק ערך שקיים ברשימת התחומים — פרמטר שהומצא ב-URL (או רישום ישן
	   של תחום שנמחק) לא יוצר אפשרות חדשה בבורר. ערך שחזר מכישלון ולידציה
	   גובר על שניהם: הוא מה שהגולש הקליד עכשיו.

	   ההשוואה גם מול value וגם מול label: המסילה שולחת את שם התצוגה, אבל
	   לקטגוריה מובנית ששמה נדרס במסך הניהול ה-value הוא השם הקנוני הישן
	   (ראו getCategoryOptions) — השוואה מול value בלבד הפילה בשקט כל תחום
	   ששמו שונה. מוחזר ה-value של האופציה: הוא מה שהבורר באמת שולח בשליחה. */
	const validCategory = (/** @type {string | null | undefined} */ q) => {
		const name = q?.trim();
		if (!name) return '';
		const hit = categoryOptions.find(
			(/** @type {any} */ c) => c.value === name || c.label === name
		);
		return hit ? hit.value : '';
	};
	const queryPreset = $derived(validCategory(page.url.searchParams.get('category')));
	let sessionPreset = $state('');
	const presetCategory = $derived(queryPreset || sessionPreset);
	const initialCategory = $derived(v.category || presetCategory);

	onMount(() => {
		sessionPreset = validCategory(recallCategory());
		applyPresetCategory();
	});

	/** כתיבת התחום אל הבורר עצמו + שיגור האירועים שמעדכנים את הצעות התגיות.
	 *  נקראת פעמיים: ב-onMount (המקור מ-sessionStorage לא קיים ב-SSR, ולכן
	 *  ה-selected שברינדור לא כיסה אותו), ואחרי שחזור טיוטה — השחזור עלול
	 *  לדרוס את התחום שהגיע מדף הבית, והלחיצה שהביאה לכאן טרייה מכל טיוטה. */
	function applyPresetCategory() {
		if (!presetCategory || v.category || !formEl) return;
		const el = /** @type {HTMLSelectElement | null} */ (
			formEl.querySelector('select[name="category"]')
		);
		if (!el || el.value === presetCategory) return;
		el.value = presetCategory;
		el.dispatchEvent(new Event('input', { bubbles: true }));
		el.dispatchEvent(new Event('change', { bubbles: true }));
	}

	// ── סניפים ומקומות שירות נוספים ──
	// שורות שנפתחות בלחיצה. הן נשלחות כ-JSON בשדה מוסתר אחד ולא כשדות
	// חוזרים (ראו branches.js), ולכן גם הטיוטה וגם חזרה אחרי שגיאת ולידציה
	// עובדות עליהן בלי טיפול מיוחד. לשדות עצמם אין name — הם רק ממשק.
	let branches = $state(parseBranches(form?.values?.branches));
	const branchesJson = $derived(JSON.stringify(branches));

	function addBranch() {
		if (branches.length >= MAX_BRANCHES) return;
		branches = [...branches, { city: '', neighborhood: '', address: '' }];
	}

	/** @param {number} i */
	function removeBranch(i) {
		branches = branches.filter((_, idx) => idx !== i);
	}

	// שחזור הטיוטה כותב ל-input המוסתר ומשגר change — משם השורות חוזרות למסך
	/** @param {Event & { currentTarget: HTMLInputElement }} e */
	function syncBranches(e) {
		branches = parseBranches(e.currentTarget.value);
	}

	// ── קטגוריות נוספות ──
	// עסק שיושב ביותר מתחום אחד. נשמרות כמו הסניפים — JSON בשדה מוסתר אחד,
	// ומשם ל-extra_fields.categories (ראו ExtraCategoriesField.svelte).
	let extraCats = $state(parseExtraCategories(form?.values?.extra_categories));

	// ── תגיות ──
	// המילים שבהן יחפשו את העסק. נשמרות כמו הסניפים — JSON בשדה מוסתר אחד,
	// ומשם ל-extra_fields (ראו tags.js).
	let tags = $state(parseTags(form?.values?.tags));

	/* ההצעות נגזרות ממה שכבר מולא בטופס, ולכן הן משתנות תוך כדי ההקלדה.
	   שדות הטקסט קשורים ל-live (bind:value) ולא value={…}: ב-SSR שדה value={…}
	   נכתב מחדש בכל הרצה של אפקט התבנית (למשל submitting) ומוחק את מה שהוקלד,
	   ותקלת רשת השאירה טופס ריק. שאר השדות (בורר, תיבות) נקראים מאירועי הטופס
	   עצמו: מאזין אחד על ה-form. שחזור הטיוטה משגר input/change בעצמו
	   (ראו applyToForm ב-formDraft.ts), ולכן גם הוא נקלט כאן. */
	let live = $state({ ...(form?.values ?? {}) });

	/** @param {Event} e */
	function readField(e) {
		const el = /** @type {any} */ (e.target);
		if (el?.name && typeof el.value === 'string') live = { ...live, [el.name]: el.value };
	}

	const tagSuggestions = $derived(
		suggestTags(
			{
				name: live.name,
				category: live.category,
				subcategory: live.subcategory,
				description: live.unique_content,
				discount: live.discount,
				city: live.city,
				neighborhood: live.neighborhood,
				salesArea: live.sales_area,
				branches
			},
			{ chosen: tags, queries: data?.topQueries ?? [], popular: data?.popularTags ?? [] }
		)
	);

	// ── מיקום וזום של הלוגו והתמונות ──
	// העורך עובד על התמונה שנבחרה עכשיו, ונשלח כ-JSON בשדה מוסתר אחד.
	let logoFit = $state(parseFit(null));
	let bannerFits = $state(parseFitList([]));
	// מסגרת הלוגו בכרטיסייה — ריבוע מעוגל (ברירת מחדל) או עיגול
	let logoShape = $state(parseLogoShape(null));
	// התמונה הראשית — הבאנר של האריח בדף הבית ופתיחת הגלריה בכרטיסייה
	let mainIndex = $state(parseMainIndex(null));
	/** @type {{name: string, url: string}[]} */
	let logoPicked = $state([]);
	/** @type {{name: string, url: string}[]} */
	let bannersPicked = $state([]);

	$effect(() => {
		if (bannersPicked.length > bannerFits.length) {
			bannerFits = bannersPicked.map((_, i) => bannerFits[i] ?? { ...DEFAULT_FIT });
		}
	});

	const mediaFitJson = $derived(
		JSON.stringify({
			logo: logoFit,
			banners: bannerFits.slice(0, bannersPicked.length),
			logo_shape: logoShape,
			// בחירה שהתייתמה אחרי החלפת התמונות חוזרת לראשונה
			main: mainIndex < bannersPicked.length ? mainIndex : 0
		})
	);
</script>

<Seo
	title="הוספת עסק לאינדקס בעלי המקצוע — רישום חינם"
	description="בעלי מקצוע: הצטרפו בחינם לאינדקס בעלי המקצוע הכשירים של יוצאים לחירות. מקבלים דף עסק שמופיע בגוגל, עם תיאור, אזור שירות, טלפון, וואטסאפ ודירוגים של לקוחות. התנאי: חתימה על אמנת הקהילה והטבה לחברי הקהילה."
	path="/submit-business"
	keywords="הוספת עסק, רישום בעל מקצוע, פרסום עסק חינם, אינדקס בעלי מקצוע"
/>

<main class="mx-auto max-w-2xl px-4 py-10 sm:px-6" dir="rtl">
	{#if form?.success}
		<!-- הודעה כנה לפי מה שבאמת קרה: נשלח / כבר ממתין (עודכן).
		     בפעם השנייה לא אומרים "נשלח בהצלחה" — זה מה שגרם לשליחה שלישית.
		     כרטיס שכבר באתר לא מגיע לכאן: הטופס נשאר פתוח עם הודעת twin. -->
		<div
			class="rounded-3xl border p-10 text-center shadow-xl {form.alreadyPending
				? 'border-amber-500/30 bg-amber-900/10'
				: 'border-green-500/30 bg-green-900/10'}"
		>
			{#if form.alreadyPending}
				<div class="mb-4 text-6xl">🕒</div>
				<h1 class="mb-3 text-2xl font-black text-amber-300">
					{form.resubmitted ? 'הבקשה חזרה לבדיקה' : 'הבקשה כבר נשלחה'}
				</h1>
				<p class="mx-auto mb-8 max-w-md leading-relaxed text-gray-300">
					{#if form.resubmitted}
						העסק הזה נדחה בעבר; הפרטים שמילאתם עכשיו הוחלו על אותה בקשה והיא חזרה לתור הבדיקה של
						צוות האינדקס.
					{:else}
						העסק הזה כבר ממתין לאישור{formSentAt ? ` מאז ${formSentAt}` : ''}. הפרטים שמילאתם עכשיו
						נשמרו על אותה בקשה — אין צורך לשלוח שוב, ותקבלו מענה אחרי הבדיקה.
					{/if}
				</p>
			{:else}
				<div class="mb-4 text-6xl">✅</div>
				<h1 class="mb-3 text-2xl font-black text-green-400">הבקשה התקבלה!</h1>
				<p class="mx-auto mb-8 max-w-md leading-relaxed text-gray-300">
					העסק נשלח לצוות יוצאים לחירות ויופיע במדריך לאחר בדיקה ואישור, תודה שהצטרפתם לקהילת בעלי
					המקצוע הכשירים שלנו.
				</p>
			{/if}

			<!-- הזמנה לפרסם מוצר — עם נתון אמיתי על התנועה באתר (GA), אם יש -->
			<div
				class="mx-auto mb-6 max-w-md rounded-2xl border border-purple-500/30 bg-purple-900/15 p-5"
			>
				{#await data.siteViews then views}
					{#if views}
						<p class="mb-3 text-sm leading-relaxed text-gray-300">
							אתרנו פעיל וקהילתנו כבר נכנסה עם
							<b class="text-lg font-black text-purple-300">{views.total.toLocaleString('he-IL')}</b
							>
							צפיות בדפי האתר{sinceLabel(views.since) ? ` מאז ${sinceLabel(views.since)}` : ''} כדי למצוא
							בעל מקצוע
						</p>
					{/if}
				{/await}
				<h2 class="mb-3 text-lg font-bold text-white">מוזמנים גם לפרסם אצלנו פרסומת זמנית</h2>
				<a
					href="/advertise/builder"
					class="inline-block rounded-full bg-gradient-to-r from-purple-600 to-pink-600 px-6 py-2.5 font-bold text-white transition hover:scale-105"
					>לחצו כאן כדי להכיר את המחיר האטרקטיבי והמשתלם שלנו!</a
				>
			</div>
			<div class="flex flex-col justify-center gap-3 sm:flex-row">
				<a
					href="/"
					class="rounded-full bg-gray-800 px-6 py-3 font-bold text-blue-400 transition hover:bg-gray-700"
					>חזרה למדריך</a
				>
				<a
					href="/submit-business"
					data-sveltekit-reload
					class="rounded-full bg-gradient-to-r from-blue-600 to-purple-600 px-6 py-3 font-bold text-white transition hover:scale-105"
					>הגשת עסק נוסף</a
				>
			</div>
		</div>
	{:else}
		<div class="mb-8 text-center">
			<h1
				class="bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-3xl font-extrabold text-transparent sm:text-4xl"
			>
				הוספת עסק למדריך
			</h1>
			<p class="mt-3 text-base leading-relaxed text-gray-400">
				המדריך פתוח לבעלי מקצוע שמתחייבים להטבה בלעדית לחברי הקהילה ולתנאי הקהילה. הוספת עסק נעשית
				בשלושה שלבים פשוטים — העסק יעבור בדיקה ויתפרסם לאחר אישור.
			</p>
			<div
				class="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-base font-medium text-gray-300"
			>
				<span class="flex items-center gap-2">
					<span
						class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-blue-600 to-purple-600 text-xs font-bold text-white"
						>1</span
					>
					הרשמה לאתר
				</span>
				<span class="text-gray-600" aria-hidden="true">←</span>
				<span class="flex items-center gap-2">
					<span
						class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-blue-600 to-purple-600 text-xs font-bold text-white"
						>2</span
					>
					הוספת העסק
				</span>
				<span class="text-gray-600" aria-hidden="true">←</span>
				<span class="flex items-center gap-2">
					<span
						class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-blue-600 to-purple-600 text-xs font-bold text-white"
						>3</span
					>
					חתימה על תנאי הקהילה
				</span>
			</div>
		</div>

		{#if form?.error}
			<div
				class="mb-6 rounded-xl border border-red-500/30 bg-red-900/20 p-4 text-center text-red-300"
			>
				{form.error}
			</div>
		{/if}

		{#if draftRestored}
			<div
				class="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-green-500/30 bg-green-900/20 px-4 py-3 text-base text-green-200"
			>
				<span class="font-bold">💾 שחזרנו את מה שמילאת קודם — הטופס ממשיך מהמקום שעצרת.</span>
				<button
					type="button"
					onclick={discardDraft}
					class="rounded-full border border-green-500/40 bg-green-900/40 px-3 py-1 text-sm font-bold text-green-100 transition hover:bg-green-800/50"
				>
					התחל מטופס ריק
				</button>
			</div>
		{/if}

		<form
			bind:this={formEl}
			method="POST"
			enctype="multipart/form-data"
			use:formDraft={{
				key: DRAFT_KEY,
				exclude: DRAFT_EXCLUDE,
				onRestore: () => {
					draftRestored = true;
					applyPresetCategory();
				}
			}}
			oninput={readField}
			onchange={readField}
			use:enhance={({ cancel }) => {
				// שליחה כבר בדרך (Enter בשדה, לחיצה חוזרת) — לא שולחים שוב
				if (submitting) return cancel();
				// בדיקת שדות חובה שלנו, במקום הבועה של הדפדפן: בדפדפני-פנים של וואטסאפ/
				// טלגרם והבועה לא מוצגת, והלחיצה נראית כאילו לא עשתה כלום.
				const bad = /** @type {(HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement)[]} */ (
					[...(formEl?.querySelectorAll('input:invalid, select:invalid, textarea:invalid') ?? [])]
				);
				if (bad.length) {
					missing = [
						...new Set(
							bad.map((el) => REQUIRED_LABELS[el.name] ?? 'שדה חובה שלא מולא')
						)
					];
					// חסר רק אישור התנאים: גוללים אליו ומהבהבים אותו. חסר גם משהו אחר:
					// קודם השדות (ההודעה ליד הכפתור מונה גם את התנאים).
					if (bad.every((el) => el.name === TERMS_FIELD)) {
						tick().then(flashTerms);
					} else {
						tick().then(() => {
							document.getElementById('submit-feedback')?.scrollIntoView({
								block: 'center',
								behavior: 'smooth'
							});
							(bad.find((el) => el.name !== TERMS_FIELD) ?? bad[0]).focus({
								preventScroll: true
							});
						});
					}
					return cancel();
				}
				missing = [];
				submitting = true;
				netError = '';
				return async ({ result, update }) => {
					try {
						// תקלת רשת / קבצים גדולי מדי / שרת שלא ענה: לא מרנדרים דף שגיאה
						// (הוא מוחק את מה שמולא) — מציגים הודעה ליד הכפתור והטופס נשאר.
						if (result.type === 'error') {
							netError =
								'השליחה לא הגיעה לשרת (תקלת רשת, או שהתמונות גדולות מדי). הטופס נשמר — נסו שוב, ואם זה חוזר, הקטינו את התמונות.';
							return;
						}
						// נשלח בהצלחה — הטיוטה סיימה את תפקידה (לפני הרינדור מחדש)
						if (result.type === 'redirect' || result.type === 'success') clearDraft(DRAFT_KEY);
						await update();
					} finally {
						submitting = false;
					}
					// כשל ולידציה/שרת: ההודעה מוצגת ליד הכפתור — מוודאים שהיא בטווח הראייה
					if (result.type === 'failure') {
						await tick();
						const onlyTerms =
							Object.keys(errors).length === 1 && errors.accepted_terms && !form?.error;
						if (onlyTerms) flashTerms();
						else
							document.getElementById('submit-feedback')?.scrollIntoView({
								block: 'center',
								behavior: 'smooth'
							});
					}
				};
			}}
			class="space-y-6"
			novalidate
		>
			<!-- honeypot (מוסתר מבני-אדם) -->
			<input
				type="text"
				name="company_website"
				tabindex="-1"
				autocomplete="off"
				class="absolute right-[-9999px] h-0 w-0 opacity-0"
				aria-hidden="true"
			/>
			<input type="hidden" name="form_rendered_at" value={renderedAt} />

			<!-- פרטי העסק -->
			<fieldset class="space-y-4 rounded-2xl border border-gray-800 bg-gray-900/40 p-5">
				<legend class="px-2 text-base font-bold text-blue-400">פרטי העסק</legend>

				<div>
					<label for="name" class="mb-1 block text-base font-medium text-gray-300"
						>שם העסק / השירות *</label
					>
					<input id="name" name="name" required bind:value={live.name} class="field" />
					{#if errors.name}<p class="err">{errors.name}</p>{/if}
				</div>

				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<label for="category" class="mb-1 block text-base font-medium text-gray-300"
							>קטגוריה *</label
						>
						<select id="category" name="category" required class="field">
							<option value="" disabled selected={!initialCategory}>בחרו קטגוריה…</option>
							{#each categoryOptions as cat (cat.value)}
								<option value={cat.value} selected={initialCategory === cat.value}
									>{cat.label}</option
								>
							{/each}
						</select>
						{#if presetCategory && !v.category}
							<p class="mt-1 text-sm text-blue-300/80">
								התחום נבחר לפי המקום שממנו הגעתם — אפשר לשנות.
							</p>
						{/if}
						{#if errors.category}<p class="err">{errors.category}</p>{/if}
					</div>
					<div>
						<label for="subcategory" class="mb-1 block text-base font-medium text-gray-300"
							>תת-תחום (חופשי)</label
						>
						<input
							id="subcategory"
							name="subcategory"
							bind:value={live.subcategory}
							class="field"
						/>
					</div>
				</div>

				<!-- קטגוריות נוספות — עסק שיושב ביותר מתחום אחד מופיע בסינון
				     של כל אחד מהם (נשמרות ב-extra_fields.categories). -->
				<ExtraCategoriesField
					bind:selected={extraCats}
					options={categoryOptions}
					exclude={live.category || initialCategory}
					labelClass="mb-1 block text-base font-medium text-gray-300"
					selectClass="w-full rounded-[0.6rem] border border-gray-700 bg-gray-800 px-3 py-2 text-gray-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-900/30"
				/>

				<!-- תיבת טקסט אחת ולא שתיים ("תיאור קצר" + "מה מייחד אתכם?"): שתיהן
				     נכתבו לאותו מקום בכרטיסייה, וההפרדה רק פיצלה את מה שנכתב. -->
				<div>
					<label for="unique_content" class="mb-1 block text-base font-medium text-gray-300"
						>תיאור מורחב *</label
					>
					<textarea
						id="unique_content"
						name="unique_content"
						required
						rows="4"
						placeholder="מה אתם עושים, למי, ומה מייחד אתכם"
						class="field">{v.unique_content ?? ''}</textarea
					>
					{#if errors.unique_content}<p class="err">{errors.unique_content}</p>{/if}
				</div>

				<!-- תגיות — אחרי התיאור בכוונה: ההצעות נבנות ממה שכבר נכתב
				     למעלה, ולכן בשלב הזה הן כבר יודעות על מה מדובר. -->
				<TagsField
					bind:tags
					suggestions={tagSuggestions}
					inputClass="w-full rounded-[0.6rem] border border-gray-700 bg-gray-800 px-3 py-2 text-gray-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-900/30"
					labelClass="mb-1 block text-base font-medium text-gray-300"
				/>
			</fieldset>

			<!-- הטבה + תנאים (חובה, load-bearing) -->
			<fieldset class="space-y-4 rounded-2xl border border-green-800/40 bg-green-900/10 p-5">
				<legend class="px-2 text-base font-bold text-green-400">ההטבה לחברי הקהילה</legend>
				<div>
					<label for="discount" class="mb-1 block text-base font-medium text-gray-300"
						>ההטבה / ההנחה הבלעדית לחברי יוצאים לחירות *</label
					>
					<input
						id="discount"
						name="discount"
						required
						bind:value={live.discount}
						placeholder="למשל: 10% הנחה לחברי הקהילה"
						class="field"
					/>
					{#if errors.discount}<p class="err">{errors.discount}</p>{/if}
				</div>
				<TermsConsent
					text="אני מקבל/ת על עצמי את תנאי הקהילה של יוצאים לחירות — כולל הקוד האתי העולמי וזכות המזומן — ומתחייב/ת להטבה שציינתי לחברי הקהילה. *"
					error={errors.accepted_terms ?? ''}
				/>
			</fieldset>

			<!-- קשר ומיקום -->
			<fieldset class="space-y-4 rounded-2xl border border-gray-800 bg-gray-900/40 p-5">
				<legend class="px-2 text-base font-bold text-blue-400">קשר ומיקום</legend>
				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<label for="contact_name" class="mb-1 block text-base font-medium text-gray-300"
							>שם איש קשר *</label
						>
						<input
							id="contact_name"
							name="contact_name"
							required
							bind:value={live.contact_name}
							class="field"
						/>
						{#if errors.contact_name}<p class="err">{errors.contact_name}</p>{/if}
					</div>
					<div>
						<label for="phone" class="mb-1 block text-base font-medium text-gray-300">טלפון *</label
						>
						<input
							id="phone"
							name="phone"
							type="tel"
							required
							bind:value={live.phone}
							class="field"
						/>
						{#if errors.phone}<p class="err">{errors.phone}</p>{/if}
					</div>
				</div>
				<div>
					<label for="email" class="mb-1 block text-base font-medium text-gray-300"
						>אימייל * <span class="text-gray-500">(פרטי — לעריכת העסק בעתיד)</span></label
					>
					<input
						id="email"
						name="email"
						type="email"
						required
						bind:value={live.email}
						class="field"
					/>
					{#if errors.email}<p class="err">{errors.email}</p>{/if}
				</div>
				<div class="grid gap-4 sm:grid-cols-3">
					<div>
						<label for="city" class="mb-1 block text-base font-medium text-gray-300">עיר</label>
						<input id="city" name="city" bind:value={live.city} class="field" />
					</div>
					<div>
						<label for="neighborhood" class="mb-1 block text-base font-medium text-gray-300"
							>שכונה</label
						>
						<input
							id="neighborhood"
							name="neighborhood"
							bind:value={live.neighborhood}
							class="field"
						/>
					</div>
					<div>
						<label for="sales_area" class="mb-1 block text-base font-medium text-gray-300"
							>אזור מכירה</label
						>
						<input
							id="sales_area"
							name="sales_area"
							bind:value={live.sales_area}
							placeholder="ארצי / אונליין"
							class="field"
						/>
					</div>
				</div>
				<div>
					<label for="address" class="mb-1 block text-base font-medium text-gray-300"
						>כתובת מלאה *</label
					>
					<input
						id="address"
						name="address"
						required
						bind:value={live.address}
						class="field"
					/>
					<p class="mt-1 text-sm text-gray-500">
						העסק יופיע אוטומטית על המפה — גם כאן במדריך וגם באתר "קהילה בשכונה".
					</p>
					{#if errors.address}<p class="err">{errors.address}</p>{/if}
				</div>

				<!-- מקומות נוספים: סניף שני, מחסן, קליניקה בעיר אחרת -->
				<div class="rounded-xl border border-dashed border-gray-700 p-4">
					<div class="flex flex-wrap items-center justify-between gap-3">
						<div>
							<span class="text-sm font-medium text-gray-300">סניפים ומקומות שירות נוספים</span>
							<p class="mt-0.5 text-sm text-gray-500">
								יש לכם יותר ממקום אחד? כל מקום שתוסיפו יופיע גם הוא על המפה.
							</p>
						</div>
						<button
							type="button"
							onclick={addBranch}
							disabled={branches.length >= MAX_BRANCHES}
							class="shrink-0 rounded-full border border-blue-500/40 bg-blue-600/10 px-4 py-1.5 text-sm font-bold text-blue-300 transition hover:bg-blue-600/20 disabled:opacity-40"
						>
							＋ הוספת מקום
						</button>
					</div>

					{#each branches as branch, i (branch)}
						<div class="mt-3 rounded-lg border border-gray-700 bg-gray-900/50 p-3">
							<div class="mb-2 flex items-center justify-between gap-2">
								<span class="text-sm font-bold text-gray-400">מקום נוסף {i + 1}</span>
								<button
									type="button"
									onclick={() => removeBranch(i)}
									class="text-sm font-bold text-red-400 transition hover:text-red-300"
								>
									הסרה
								</button>
							</div>
							<div class="grid gap-3 sm:grid-cols-3">
								<input
									bind:value={branch.city}
									placeholder="עיר"
									aria-label="עיר — מקום נוסף {i + 1}"
									class="field"
								/>
								<input
									bind:value={branch.neighborhood}
									placeholder="שכונה"
									aria-label="שכונה — מקום נוסף {i + 1}"
									class="field"
								/>
								<input
									bind:value={branch.address}
									placeholder="כתובת מלאה"
									aria-label="כתובת — מקום נוסף {i + 1}"
									class="field"
								/>
							</div>
						</div>
					{/each}

					{#if branches.length >= MAX_BRANCHES}
						<p class="mt-3 text-sm text-gray-500">
							הגעתם ל-{MAX_BRANCHES} מקומות — אפשר לפרט את השאר בשדה "אזור מכירה".
						</p>
					{/if}

					<input type="hidden" name="branches" value={branchesJson} onchange={syncBranches} />
				</div>
			</fieldset>

			<!-- תמונות — מיד אחרי השם, הטלפון והכתובת: זה מה שרואים בכרטיסייה -->
			<fieldset class="space-y-4 rounded-2xl border border-gray-800 bg-gray-900/40 p-5">
				<legend class="px-2 text-base font-bold text-blue-400">תמונות וסרטון</legend>
				<div>
					<span id="lbl-logo" class="mb-1 block text-base font-medium text-gray-300"
						>לוגו העסק</span
					>
					<ImageDropField
						name="logo"
						labelledBy="lbl-logo"
						hint="PNG או JPG — כל גודל, מוקטנת אוטומטית"
						bind:previews={logoPicked}
					/>
					{#if logoPicked[0]}
						<!-- מסגרת הלוגו: הבחירה משנה מיד את התצוגה המקדימה -->
						<div class="mt-3 flex items-center gap-2 text-sm">
							<span class="text-gray-400">מסגרת הלוגו:</span>
							{#each [['square', 'מרובע'], ['circle', 'עגול']] as [value, label] (value)}
								<button
									type="button"
									onclick={() => (logoShape = /** @type {any} */ (value))}
									aria-pressed={logoShape === value}
									class="rounded-lg border px-3 py-1 font-bold transition {logoShape === value
										? 'border-blue-500/60 bg-blue-500/10 text-blue-300'
										: 'border-gray-700 text-gray-400 hover:border-gray-500'}"
								>
									{label}
								</button>
							{/each}
						</div>
						<div class="mt-3">
							<ImageFitEditor
								src={logoPicked[0].url}
								bind:fit={logoFit}
								aspect="square"
								mode="contain"
								label="לוגו"
								round={logoShape === 'circle'}
							/>
						</div>
					{/if}
					{#if errors.logo}<p class="err">{errors.logo}</p>{/if}
				</div>
				<div>
					<span id="lbl-banners" class="mb-1 block text-base font-medium text-gray-300"
						>תמונות העסק (עד {MAX_BANNERS} תמונות, כל גודל, מוקטנות אוטומטית)</span
					>
					<ImageDropField
						name="banners"
						labelledBy="lbl-banners"
						multiple
						max={MAX_BANNERS}
						hint="אפשר לגרור כמה תמונות יחד, או אחת בכל פעם"
						bind:previews={bannersPicked}
					/>
					{#each bannersPicked as p, i (p.url)}
						<div class="mt-3">
							<div class="mb-1 flex flex-wrap items-center gap-2 text-sm">
								<span class="font-bold text-gray-400">תמונה {i + 1}</span>
								<!-- התמונה הראשית: הבאנר של האריח בדף הבית, פתיחת הגלריה
								     בכרטיסייה ותמונת השיתוף -->
								{#if mainIndex === i}
									<span
										class="rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 font-bold text-amber-300"
										>★ ראשית</span
									>
								{:else}
									<button
										type="button"
										onclick={() => (mainIndex = i)}
										class="rounded-full border border-gray-700 px-2 py-0.5 font-bold text-gray-400 transition hover:border-amber-500/50 hover:text-amber-300"
									>
										☆ הפוך לראשית
									</button>
								{/if}
							</div>
							<ImageFitEditor
								src={p.url}
								bind:fit={bannerFits[i]}
								aspect="wide"
								label="תמונה {i + 1}"
								highlight={mainIndex === i}
							/>
						</div>
					{/each}
					{#if bannersPicked.length > 1}
						<p class="mt-2 text-sm text-gray-500">
							התמונה הראשית היא שמופיעה באריח של העסק בדף הבית ובשיתוף.
						</p>
					{/if}
					{#if errors.banners}<p class="err">{errors.banners}</p>{/if}
				</div>
				<!-- סרטון התדמית הוא נגן מוטמע בכרטיסייה, ולכן שדה משלו ולא
				     שורה ברשימת הקישורים — שם יושב ערוץ היוטיוב -->
				<div>
					<label for="video" class="mb-1 block text-base font-medium text-gray-300"
						>סרטון תדמית (קישור ליוטיוב)</label
					>
					<input
						id="video"
						name="video"
						bind:value={live.video}
						placeholder="https://youtube.com/watch?v=…"
						class="field"
					/>
					<p class="mt-1 text-sm text-gray-500">הסרטון יוטמע בכרטיסייה ויוצג לגולשים.</p>
					{#if errors.video}<p class="err">{errors.video}</p>{/if}
				</div>
				<!-- תעודות — מגירה נפרדת מהתמונות -->
				<details class="rounded-xl border border-gray-800 bg-gray-900/40 p-3">
					<summary class="cursor-pointer text-base font-medium text-gray-300">
						📜 תעודות ורישיונות (אופציונלי, עד {MAX_CERTIFICATES})
					</summary>
					<div class="mt-3">
						<span class="sr-only" id="lbl-certs">תעודות</span>
						<ImageDropField
							name="certificates"
							labelledBy="lbl-certs"
							multiple
							max={MAX_CERTIFICATES}
							hint="רישיון, כשרות, הסמכה — כל גודל, מוקטנת אוטומטית"
						/>
						{#if errors.certificates}<p class="err">{errors.certificates}</p>{/if}
					</div>
				</details>
				<input type="hidden" name="media_fit" value={mediaFitJson} />
			</fieldset>

			<!-- נוכחות דיגיטלית -->
			<fieldset class="space-y-4 rounded-2xl border border-gray-800 bg-gray-900/40 p-5">
				<legend class="px-2 text-base font-bold text-blue-400">נוכחות דיגיטלית</legend>
				<!-- הרשתות והקישורים — הרשימה, התוויות והדוגמאות מגיעות מ-socialLinks.js,
				     אותו מקור שממנו נבנים טופס העריכה ושורת הלוגואים בכרטיסייה. -->
				<div class="grid gap-4 sm:grid-cols-2">
					{#each LINK_FIELDS as [k, lbl, ph] (k)}
						<div>
							<label for={k} class="mb-1 block text-base font-medium text-gray-300">{lbl}</label>
							<input id={k} name={k} bind:value={live[k]} placeholder={ph} class="field" />
							{#if errors[k]}<p class="err">{errors[k]}</p>{/if}
						</div>
					{/each}
				</div>
			</fieldset>

			{#if twin}
				<!-- הפרטים כבר קיימים: כנראה בעל העסק מנסה לשפר את הכרטיס שלו בהגשה
				     חדשה. מפנים אותו לעריכה, ומבהירים שעסק נוסף צריך שם אחר. -->
				<div
					class="rounded-2xl border border-amber-500/40 bg-amber-900/15 p-4 text-base text-amber-100"
					role="alert"
				>
					<p class="font-black text-amber-300">⚠️ הפרטים שהזנתם כבר קיימים באתר</p>
					<p class="mt-1 leading-relaxed">
						יש כבר {twin.listed ? 'כרטיס' : 'בקשה ממתינה'} בשם "<b>{twin.name}</b>" עם אותו טלפון או
						אימייל.
						{#if twin.listed}
							מנסים לערוך ולשפר את הכרטיס שלכם? {twin.canEdit
								? 'עברו למצב עריכה.'
								: 'התחברו, ובאזור האישי עברו לעריכת הכרטיס.'}
						{:else}
							מנסים לעדכן אותה? אפשר לשלוח את הפרטים החדשים לאותה בקשה.
						{/if}
						אם לא — מותר לרשום כמה עסקים, רק שימו לב שלכל אחד שם אחר!
					</p>
					<div class="mt-3 flex flex-wrap gap-2">
						{#if twin.listed}
							<!-- eslint-disable svelte/no-navigation-without-resolve -- יעד מחושב בשרת (twinInfo) -->
							<a
								href={twin.editHref}
								class="rounded-full bg-amber-500 px-4 py-1.5 text-sm font-bold text-gray-950 transition hover:bg-amber-400"
								>✏️ {twin.canEdit ? 'לעריכת הכרטיס' : 'התחברות ועריכה'}</a
							>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{:else}
							<button
								type="submit"
								name="twin_choice"
								value="update:{twin.documentId}"
								disabled={submitting}
								class="rounded-full bg-amber-500 px-4 py-1.5 text-sm font-bold text-gray-950 transition hover:bg-amber-400 disabled:opacity-50"
								>🔄 זה אותו עסק — עדכנו את הבקשה</button
							>
						{/if}
						{#if twin.variant}
							<button
								type="submit"
								name="twin_choice"
								value="new"
								disabled={submitting}
								class="rounded-full border border-amber-500/50 px-4 py-1.5 text-sm font-bold text-amber-200 transition hover:bg-amber-900/40 disabled:opacity-50"
								>➕ זה עסק אחר — שלחו כעסק נוסף</button
							>
						{/if}
					</div>
				</div>
			{/if}

			{#if !logoPicked.length && !bannersPicked.length}<NoImageNotice />{/if}

			<!-- משוב ליד הכפתור: שגיאות שהופיעו בראש הדף או בשדה שנגלל מחוץ למסך
			     גרמו ל"לחצתי ולא קרה כלום". כאן המשתמש רואה אותן בדיוק איפה שלחץ. -->
			{#if netError || missing.length || form?.error || Object.keys(errors).length}
				<div
					id="submit-feedback"
					role="alert"
					class="rounded-xl border border-red-500/40 bg-red-900/25 p-4 text-base text-red-200"
				>
					<p class="font-black">⚠️ העסק עדיין לא נשלח</p>
					{#if missing.length}
						<p class="mt-1">חסר למלא:</p>
						<ul class="mt-1 list-inside list-disc">
							{#each missing as m, i (i)}
								<li>{m}</li>
							{/each}
						</ul>
					{:else if netError}
						<p class="mt-1">{netError}</p>
					{:else if form?.error}
						<p class="mt-1">{form.error}</p>
					{/if}
					{#if Object.keys(errors).length}
						<ul class="mt-1 list-inside list-disc">
							{#each Object.values(errors) as msg (msg)}
								<li>{msg}</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/if}

			<button
				type="submit"
				disabled={submitting}
				class="w-full rounded-full bg-gradient-to-r from-blue-600 to-purple-600 px-6 py-3.5 text-lg font-bold text-white shadow-lg transition hover:scale-[1.02] active:scale-95 disabled:opacity-50"
			>
				{submitting ? 'שומר… (העלאת תמונות יכולה לקחת עד דקה, אל תסגרו את הדף)' : 'שליחת העסק לאישור'}
			</button>
			<p class="text-center text-sm text-gray-500">
				* שדות חובה. הפרטים נשלחים לצוות האינדקס לאישור.
			</p>
		</form>
	{/if}
</main>

<style>
	/* הבהוב תיבת אישור התנאים כשחסר סימון */
	:global(.terms-blink) {
		animation: terms-blink 0.8s ease-in-out 4;
		border-radius: 0.75rem;
	}
	@keyframes terms-blink {
		0%,
		100% {
			background: transparent;
			box-shadow: 0 0 0 0 transparent;
		}
		50% {
			background: rgba(245, 158, 11, 0.28);
			box-shadow: 0 0 0 6px rgba(245, 158, 11, 0.45);
		}
	}
	.field {
		width: 100%;
		border-radius: 0.6rem;
		border: 1px solid #374151;
		background: #1f2937;
		padding: 0.55rem 0.75rem;
		color: #f3f4f6;
		outline: none;
	}
	.field:focus {
		border-color: #3b82f6;
		box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
	}
	.err {
		margin-top: 0.25rem;
		font-size: 0.875rem;
		color: #f87171;
	}
</style>
