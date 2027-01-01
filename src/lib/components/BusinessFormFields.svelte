<script>
	// שדות טופס עריכת כרטיסייה — משותפים לבעל העסק (/business/[id]/edit)
	// ולפאנל הניהול (/admin/business/[id]). הרכיב מרנדר שדות בלבד, בלי
	// <form> ובלי כפתור שמירה: כל מסך עוטף אותו ב-action משלו.
	//
	// canModerate מוסיף את שדות הניהול (סטטוס). הוא רק מסתיר
	// אותם — האכיפה עצמה בשרת (ראו $lib/server/businessEdit.js).
	import { videoEmbed, TV_MY_VIDEOS } from '$lib/videoEmbed.js';
	import { uploadVideo, videoFileProblem } from '$lib/tvUploadClient.js';
	import { mediaUrl } from '$lib/businessShape.js';
	import { CATEGORIES, parseExtraCategories } from '$lib/categories.js';
	import { serverField } from '$lib/serverField.svelte.js';
	import { MAX_BRANCHES, parseBranches } from '$lib/branches.js';
	import { LINK_FIELDS, parseExtraLinks } from '$lib/socialLinks.js';
	import ExtraCategoriesField from '$lib/components/ExtraCategoriesField.svelte';
	import ImageDropField from '$lib/components/ImageDropField.svelte';
	import NoImageNotice from '$lib/components/NoImageNotice.svelte';
	import ImageFitEditor from '$lib/components/ImageFitEditor.svelte';
	import TagsField from '$lib/components/TagsField.svelte';
	import { parseTags } from '$lib/tags.js';
	import { parseCertificates, MAX_CERTIFICATES } from '$lib/certificates.js';
	import { suggestTags } from '$lib/tagSuggest.js';
	import {
		parseFit,
		parseFitList,
		parseLogoShape,
		parseMainIndex,
		DEFAULT_FIT,
		MAX_BANNERS
	} from '$lib/mediaFit.js';

	/** @type {{
	 *   biz: any,
	 *   errors?: Record<string,string>,
	 *   canModerate?: boolean,
	 *   categories?: Array<{value:string,label:string}> | null,
	 *   tagQueries?: string[],
	 *   tagPool?: string[]
	 * }} */
	let {
		biz,
		errors = {},
		canModerate = false,
		categories = null,
		// מה שגולשים חיפשו באתר ומה שכבר רשום על כרטיסיות אחרות — מזינים את
		// הצעת התגיות. אופציונליים: בלעדיהם ההצעות עדיין נבנות מהכרטיסייה,
		// מהטקסונומיה ומהנרדפות.
		tagQueries = [],
		tagPool = []
	} = $props();

	// ── העלאת סרטון מהמכשיר ישר לחירות TV (tvUploadClient.js) ──
	// הקובץ עולה בחלקים מהדפדפן ל-TV; בסיום הקישור נכנס לשדה הסרטון.
	let vidBusy = $state(false);
	let vidAir = $state(true);
	let vidMsg = $state('');
	let vidErr = $state(false);
	let vidDrag = $state(false);
	/** @type {File|null} הקובץ שנכשל, ל"נסו שוב" בלי לבחור מחדש */
	let vidFile = $state.raw(null);
	/** @type {{ticket: string, endpoint: string}|null} אותו כרטיס בניסיון חוזר = ממשיכים מאיפה שנעצר */
	let vidTicket = null;

	/** @param {File|null|undefined} file */
	async function pickVideo(file) {
		if (!file || vidBusy) return;
		vidErr = false;
		const problem = videoFileProblem(file);
		if (problem) {
			vidErr = true;
			vidMsg = problem;
			return;
		}
		vidBusy = true;
		try {
			if (file !== vidFile) vidTicket = null;
			vidFile = file;
			if (!vidTicket) {
				vidMsg = 'מתחבר לחירות TV…';
				const res = await fetch('/api/tv-upload', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ businessId: biz.documentId, air: vidAir })
				});
				const out = await res.json().catch(() => null);
				if (!res.ok || !out?.ticket)
					throw new Error(out?.error || 'לא הצלחנו להתחבר לחירות TV. נסו שוב בעוד רגע.');
				vidTicket = out;
			}
			const done = await uploadVideo(file, /** @type {any} */ (vidTicket), (t) => (vidMsg = t));
			f.video.value = done.url;
			vidMsg = `הסרטון התקבל ✓ לחצו על כפתור השמירה כדי שיופיע בכרטיסייה. העיבוד בחירות TV לוקח כמה דקות${vidAir ? ', ואז נשלחת לצוות בקשת שידור' : ''}.`;
			vidFile = null;
			vidTicket = null;
		} catch (e) {
			vidErr = true;
			vidMsg =
				e instanceof Error && !(e instanceof TypeError)
					? e.message
					: 'החיבור נפל. בדקו את האינטרנט ונסו שוב.';
			if (vidMsg.includes('פג הזמן')) vidTicket = null;
		} finally {
			vidBusy = false;
		}
	}

	// הרשימה מהשרת כוללת את דריסות הסופר-אדמין (שמות וקטגוריות שנוספו);
	// בלי פרופ נופלים לרשימה הסטטית. קטגוריה ישנה שאינה ברשימה עדיין
	// מוצגת כאופציה כדי לא לאבד אותה.
	const categoryOptions = $derived.by(() => {
		const base =
			Array.isArray(categories) && categories.length
				? categories
				: CATEGORIES.map((c) => ({ value: c, label: c }));
		return biz.category && !base.some((o) => o.value === biz.category)
			? [{ value: biz.category, label: biz.category }, ...base]
			: base;
	});

	// התחום הראשי מוחזק כ-state כדי שבורר הקטגוריות הנוספות ידע לא להציע
	// אותו שוב — גם כשהוא מוחלף תוך כדי עריכה
	let category = $state(biz.category ?? '');

	// קטגוריות נוספות — עסק שיושב ביותר מתחום אחד. באותה עמודת json של
	// הסניפים והתגיות, ונוסעות כ-JSON בשדה מוסתר אחד (ראו ExtraCategoriesField).
	let extraCats = $state(parseExtraCategories(biz.extra_fields?.categories));

	const banners = $derived(Array.isArray(biz.banners) ? biz.banners : []);
	// לאוסף אין עמודת email — אימייל הבעלים יושב ב-extra_fields
	const ownerEmail = $derived(biz.extra_fields?.owner_email ?? '');

	// לסלוגן אין עמודה משלו באוסף, והוא יושב בעמודת ה-json (ראו businessEdit.js).
	const slogan = $derived(biz.extra_fields?.slogan ?? '');

	// טיקטוק, X, לינקדאין ו"נוסף" יושבים ב-extra_fields.links ולא בעמודה
	// משלהם, ולכן הערך שלהם נשלף משם ולא מ-biz הישר (ראו socialLinks.js).
	const links = $derived(parseExtraLinks(biz.extra_fields?.links));
	const linkValue = (/** @type {string} */ k) => links[k] ?? biz[k] ?? '';

	/* השדות עצמם: bind:value על ערך מהשרת (ראו serverField), לא value={…} —
	   ב-SSR שדה value={…} נכתב מחדש בכל שינוי בטופס (תמונה, תגית, שמירה) ומוחק
	   את מה שהוקלד. מעבר לעסק אחר (biz.id) מאפס את כולם. */
	const field = (/** @type {() => string} */ get) => serverField(get, () => biz.id);
	const f = {
		name: field(() => biz.name ?? ''),
		slogan: field(() => slogan),
		subcategory: field(() => biz.subcategory ?? ''),
		discount: field(() => biz.discount ?? ''),
		contact_name: field(() => biz.contact_name ?? ''),
		phone: field(() => biz.phone ?? ''),
		email: field(() => ownerEmail),
		address: field(() => biz.address ?? ''),
		city: field(() => biz.city ?? ''),
		neighborhood: field(() => biz.neighborhood ?? ''),
		sales_area: field(() => biz.sales_area ?? ''),
		video: field(() => linkValue('video'))
	};
	const linkFields = Object.fromEntries(LINK_FIELDS.map(([k]) => [k, field(() => linkValue(k))]));

	// סניפים ומקומות שירות נוספים — באותה עמודת json, ונשלחים כ-JSON בשדה
	// מוסתר אחד (ראו branches.js). לשדות שעל המסך אין name: הם רק ממשק.
	let branches = $state(parseBranches(biz.extra_fields?.branches));
	const branchesJson = $derived(JSON.stringify(branches));

	function addBranch() {
		if (branches.length >= MAX_BRANCHES) return;
		branches = [...branches, { city: '', neighborhood: '', address: '' }];
	}

	/** @param {number} i */
	function removeBranch(i) {
		branches = branches.filter((_, idx) => idx !== i);
	}

	// תגיות — המילים שבהן מחפשים את העסק, באותה עמודת json ובאותו דפוס של
	// שדה מוסתר יחיד (ראו tags.js). ההצעות נגזרות מהכרטיסייה עצמה, ולכן גם
	// כרטיסייה ותיקה שנערכת מקבלת את המילים שחסרות לה.
	let tags = $state(parseTags(biz.extra_fields?.tags));
	const tagSuggestions = $derived(
		suggestTags(
			{
				name: biz.name,
				category: biz.category,
				subcategory: biz.subcategory,
				description: biz.unique_content || biz.description,
				discount: biz.discount,
				city: biz.city,
				neighborhood: biz.neighborhood,
				salesArea: biz.sales_area,
				branches
			},
			{ chosen: tags, queries: tagQueries, popular: tagPool }
		)
	);

	// ── מיקום וזום של הלוגו והתמונות ──
	// העורך עובד על מה שרואים: קובץ חדש שנבחר גובר על התמונה השמורה.
	// הערכים נוסעים כ-JSON בשדה מוסתר אחד ונשמרים ב-extra_fields.media_fit.

	/** רשימת fit באורך שמכסה את כל התמונות שיוצגו.
	 * @param {{x:number,y:number,z:number}[]} list @param {number} n */
	function padFits(list, n) {
		return Array.from(
			{ length: Math.max(n, list.length) },
			(_, i) => list[i] ?? { ...DEFAULT_FIT }
		);
	}

	let logoFit = $state(parseFit(biz.extra_fields?.media_fit?.logo));
	// תמונה שאין לה עדיין fit שמור מקבלת ברירת מחדל כבר כאן, ולא ב-$effect
	// בלבד: אפקטים אינם רצים ב-SSR, וכרטיסייה עם תמונות שמעולם לא מוקמו
	// הגיעה לעורך עם fit=undefined והפילה את הדף (500) לפני ההידרציה.
	let bannerFits = $state(
		padFits(parseFitList(biz.extra_fields?.media_fit?.banners), banners.length)
	);
	// מסגרת הלוגו בכרטיסייה — ריבוע מעוגל או עיגול, נוסע באותו json
	let logoShape = $state(parseLogoShape(biz.extra_fields?.media_fit?.logo_shape));
	// התמונה הראשית — הבאנר של האריח בדף הבית ופתיחת הגלריה בכרטיסייה
	let mainIndex = $state(parseMainIndex(biz.extra_fields?.media_fit?.main));
	/** @type {{name: string, url: string}[]} */
	let logoPicked = $state([]);
	/** @type {{name: string, url: string}[]} */
	let bannersPicked = $state([]);

	const logoPreview = $derived(logoPicked[0]?.url || mediaUrl(biz.logo));

	// ── התמונות: הקיימות נשארות, והחדשות מתווספות אחריהן ──
	// זה בדיוק הסדר שהשרת יכתוב (ראו businessEdit.js), ולכן ה-media_fit
	// שנוסע לפי אינדקס מתאר את אותן תמונות גם אחרי השמירה.
	/** @type {number[]} */
	let removedIds = $state([]);
	const keptBanners = $derived(
		banners.filter((/** @type {any} */ b) => b?.id && !removedIds.includes(b.id))
	);
	const slotsLeft = $derived(Math.max(0, MAX_BANNERS - keptBanners.length));
	/** @type {string[]} */
	const bannerPreviews = $derived([
		...keptBanners.map((/** @type {any} */ b) => mediaUrl(b)),
		...bannersPicked.map((p) => p.url)
	]);

	/** הסרת תמונה קיימת — גם ה-fit שלה יורד, אחרת כל מה שאחריה מוסט.
	 * @param {number} id */
	function removeBanner(id) {
		const i = keptBanners.findIndex((/** @type {any} */ b) => b.id === id);
		removedIds = [...removedIds, id];
		if (i < 0) return;
		bannerFits = bannerFits.filter((_, idx) => idx !== i);
		if (mainIndex === i) mainIndex = 0;
		else if (mainIndex > i) mainIndex -= 1;
	}

	// ובצד הלקוח — בחירת קבצים חדשים מוסיפה תצוגות מקדימות מעבר לרשימה
	$effect(() => {
		if (bannerPreviews.length > bannerFits.length) {
			bannerFits = padFits(bannerFits, bannerPreviews.length);
		}
	});

	// ── תעודות: מגירה נפרדת, נשמרות ב-extra_fields.certificates ──
	const certs = $derived(parseCertificates(biz.extra_fields?.certificates));
	/** @type {number[]} */
	let removedCertIds = $state([]);
	const keptCerts = $derived(certs.filter((c) => !removedCertIds.includes(c.id)));
	// קישור "הוספת תעודה" מדף העסק (#certs) פותח את המגירה
	let certsOpen = $state(certs.length > 0);
	$effect(() => {
		if (location.hash === '#certs') {
			certsOpen = true;
			document.getElementById('certs')?.scrollIntoView({ block: 'center' });
		}
	});
	const certSlotsLeft = $derived(Math.max(0, MAX_CERTIFICATES - keptCerts.length));

	const mediaFitJson = $derived(
		JSON.stringify({
			logo: logoFit,
			banners: bannerFits.slice(0, bannerPreviews.length),
			logo_shape: logoShape,
			// תמונה ראשית שכבר לא קיימת (הועלו תמונות חדשות) חוזרת לראשונה
			main: mainIndex < bannerPreviews.length ? mainIndex : 0
		})
	);

	const INPUT =
		'w-full rounded-xl border border-gray-700 bg-gray-900/60 px-4 py-2.5 text-sm text-gray-100 placeholder:text-gray-600 focus:border-blue-500/60 focus:outline-none';
	const LABEL = 'mb-1.5 block text-sm font-bold text-gray-300';
	const SECTION = 'rounded-2xl border border-gray-800 bg-gray-900/40 p-5';

	/** @param {string} k */
	const err = (k) => errors?.[k] ?? '';
</script>

<!-- פרטי העסק -->
<section class={SECTION}>
	<h2 class="mb-4 font-bold text-gray-200">פרטי העסק</h2>
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
		<div>
			<label class={LABEL} for="f-name">שם העסק *</label>
			<input id="f-name" name="name" bind:value={f.name.value} class={INPUT} required />
			{#if err('name')}<p class="mt-1 text-xs text-red-400">{err('name')}</p>{/if}
		</div>
		{#if canModerate}
			<div>
				<label class={LABEL} for="f-status">סטטוס</label>
				<select id="f-status" name="status" value={biz.status ?? 'pending'} class={INPUT}>
					<option value="pending">ממתין</option>
					<option value="approved">מאושר</option>
					<option value="frozen">מוקפא (מוסר מהאתר)</option>
					<option value="rejected">נדחה</option>
				</select>
				{#if err('status')}<p class="mt-1 text-xs text-red-400">{err('status')}</p>{/if}
			</div>
		{/if}
		<!-- אין שדה "כותרת" נפרד: הכותרת שבראש הכרטיסייה היא שם העסק עצמו.
		     שני שדות לאותו משפט רק גרמו לבעל העסק לכתוב אותו פעמיים. -->
		<div>
			<label class={LABEL} for="f-slogan">במשפט אחד: מה אתם עושים? (מוצג בכרטיסייה)</label>
			<input
				id="f-slogan"
				name="slogan"
				bind:value={f.slogan.value}
				maxlength="70"
				placeholder="לדוגמה: אספקה של מוצרים כלי בית ומוצרי חשמל"
				class={INPUT}
			/>
		</div>
		<div>
			<label class={LABEL} for="f-category">קטגוריה</label>
			<select id="f-category" name="category" bind:value={category} class={INPUT}>
				<option value="">— ללא —</option>
				{#each categoryOptions as c (c.value)}
					<option value={c.value}>{c.label}</option>
				{/each}
			</select>
		</div>
		<div>
			<label class={LABEL} for="f-subcategory">תת-קטגוריה / פירוט</label>
			<input id="f-subcategory" name="subcategory" bind:value={f.subcategory.value} class={INPUT} />
		</div>
		<!-- קטגוריות נוספות — העסק מופיע בסינון של כל תחום שסומן
		     (extra_fields.categories, ראו ExtraCategoriesField) -->
		<div class="sm:col-span-2">
			<ExtraCategoriesField
				bind:selected={extraCats}
				options={categoryOptions}
				exclude={category}
				labelClass={LABEL}
				selectClass={INPUT}
			/>
		</div>
		<!-- אין שדה "תיאור קצר": הסלוגן הוא המשפט הקצר של הכרטיסייה, וכל הטקסט
		     הארוך יושב ב"תיאור מורחב". שדה שלישי לאותו תפקיד רק פיצל את מה
		     שבעל העסק כותב בין שתי תיבות; הטקסטים שנכתבו בו מוזגו לכאן. -->
		<div class="sm:col-span-2">
			<label class={LABEL} for="f-unique">תיאור מורחב (מוצג בעמוד העסק)</label>
			<textarea
				id="f-unique"
				name="unique_content"
				rows="4"
				class={INPUT}
				value={biz.unique_content ?? ''}
			></textarea>
		</div>
		<div class="sm:col-span-2">
			<label class={LABEL} for="f-discount">🎁 ההטבה הבלעדית לחברי הקהילה</label>
			<input id="f-discount" name="discount" bind:value={f.discount.value} class={INPUT} />
		</div>
		<div class="sm:col-span-2">
			<TagsField bind:tags suggestions={tagSuggestions} inputClass={INPUT} labelClass={LABEL} />
		</div>
	</div>
</section>

<!-- יצירת קשר -->
<section class={SECTION}>
	<h2 class="mb-4 font-bold text-gray-200">יצירת קשר</h2>
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
		<div>
			<label class={LABEL} for="f-contact">שם איש קשר</label>
			<input id="f-contact" name="contact_name" bind:value={f.contact_name.value} class={INPUT} />
		</div>
		<div>
			<label class={LABEL} for="f-phone">טלפון</label>
			<input id="f-phone" name="phone" dir="ltr" bind:value={f.phone.value} class={INPUT} />
		</div>
		<div class="sm:col-span-2">
			<label class={LABEL} for="f-email">אימייל בעל העסק</label>
			<input
				id="f-email"
				name="email"
				type="email"
				dir="ltr"
				bind:value={f.email.value}
				class={INPUT}
			/>
			<p class="mt-1 text-xs text-gray-500">
				לא מוצג באתר. משמש לזיהוי בעל הכרטיסייה כשהוא נרשם למערכת.
			</p>
			{#if err('email')}<p class="mt-1 text-xs text-red-400">{err('email')}</p>{/if}
		</div>
	</div>
</section>

<!-- מיקום -->
<section class={SECTION}>
	<h2 class="mb-4 font-bold text-gray-200">מיקום</h2>
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
		<div class="sm:col-span-2">
			<label class={LABEL} for="f-address">כתובת מלאה</label>
			<input id="f-address" name="address" bind:value={f.address.value} class={INPUT} />
		</div>
		<div>
			<label class={LABEL} for="f-city">עיר</label>
			<input id="f-city" name="city" bind:value={f.city.value} class={INPUT} />
		</div>
		<div>
			<label class={LABEL} for="f-neighborhood">שכונה</label>
			<input
				id="f-neighborhood"
				name="neighborhood"
				bind:value={f.neighborhood.value}
				class={INPUT}
			/>
		</div>
		<div class="sm:col-span-2">
			<label class={LABEL} for="f-sales">אזור מכירה / שירות</label>
			<input id="f-sales" name="sales_area" bind:value={f.sales_area.value} class={INPUT} />
		</div>

		<!-- מקומות נוספים: סניף שני, מחסן, קליניקה בעיר אחרת -->
		<div class="rounded-xl border border-dashed border-gray-700 p-4 sm:col-span-2">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div>
					<span class="text-sm font-bold text-gray-300">סניפים ומקומות שירות נוספים</span>
					<p class="mt-0.5 text-xs text-gray-500">כל מקום שיתווסף יופיע גם הוא על המפה.</p>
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
				<div class="mt-3 rounded-lg border border-gray-700 bg-gray-900/60 p-3">
					<div class="mb-2 flex items-center justify-between gap-2">
						<span class="text-xs font-bold text-gray-400">מקום נוסף {i + 1}</span>
						<button
							type="button"
							onclick={() => removeBranch(i)}
							class="text-xs font-bold text-red-400 transition hover:text-red-300">הסרה</button
						>
					</div>
					<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
						<input
							bind:value={branch.city}
							placeholder="עיר"
							aria-label="עיר — מקום נוסף {i + 1}"
							class={INPUT}
						/>
						<input
							bind:value={branch.neighborhood}
							placeholder="שכונה"
							aria-label="שכונה — מקום נוסף {i + 1}"
							class={INPUT}
						/>
						<input
							bind:value={branch.address}
							placeholder="כתובת מלאה"
							aria-label="כתובת — מקום נוסף {i + 1}"
							class={INPUT}
						/>
					</div>
				</div>
			{/each}

			<input type="hidden" name="branches" value={branchesJson} />
		</div>
	</div>
</section>

<!-- מדיה — מיד אחרי המיקום, כי התמונה היא הדבר הראשון שרואים בכרטיסייה -->
<section class={SECTION}>
	<h2 class="mb-4 font-bold text-gray-200">מדיה</h2>
	<div class="grid grid-cols-1 gap-6 sm:grid-cols-2">
		<div>
			<span class={LABEL} id="lbl-logo">לוגו</span>
			{#if mediaUrl(biz.logo)}
				<img
					src={mediaUrl(biz.logo)}
					alt="הלוגו הנוכחי של העסק"
					loading="lazy"
					decoding="async"
					class="mb-2 h-20 w-20 rounded-xl object-cover"
				/>
				<label class="mb-2 flex items-center gap-2 text-xs text-gray-400">
					<input type="checkbox" name="remove_logo" class="accent-red-500" /> הסר את הלוגו הנוכחי
				</label>
			{:else}
				<p class="mb-2 text-xs text-gray-600">אין לוגו</p>
			{/if}
			<ImageDropField
				name="logo"
				labelledBy="lbl-logo"
				hint="כל גודל — התמונה מוקטנת אוטומטית"
				bind:previews={logoPicked}
			/>
			<!-- מסגרת הלוגו: הבחירה משנה מיד את התצוגה המקדימה שמעליה, כדי
			     שהבחירה תיעשה על מה שרואים ולא על תיאור -->
			<div class="mt-3 flex items-center gap-2 text-xs">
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
			{#if logoPreview}
				<div class="mt-3">
					<ImageFitEditor
						src={logoPreview}
						bind:fit={logoFit}
						aspect="square"
						mode="contain"
						label="לוגו"
						round={logoShape === 'circle'}
					/>
				</div>
			{/if}
			{#if err('logo')}<p class="mt-1 text-xs text-red-400">{err('logo')}</p>{/if}
		</div>
		<div>
			<span class={LABEL} id="lbl-banners">תמונות העסק (עד {MAX_BANNERS})</span>
			<!-- התמונות שסומנו להסרה נוסעות כמזהים; השרת מוריד רק אותן -->
			{#each removedIds as id (id)}
				<input type="hidden" name="remove_banner_ids" value={id} />
			{/each}
			{#if slotsLeft}
				<ImageDropField
					name="banners"
					labelledBy="lbl-banners"
					multiple
					max={slotsLeft}
					hint="אפשר להוסיף עוד {slotsLeft} — כל גודל, מוקטנות אוטומטית. התמונות הקיימות נשארות."
					bind:previews={bannersPicked}
				/>
			{:else}
				<p class="rounded-xl border border-gray-800 bg-gray-900/40 p-3 text-xs text-gray-500">
					יש כאן כבר {MAX_BANNERS} תמונות — הסירו אחת כדי להוסיף חדשה.
				</p>
			{/if}
			{#if !bannerPreviews.length}
				<p class="mt-2 text-xs text-gray-600">אין תמונות</p>
			{/if}
			<!-- המפתח כולל את האינדקס: ה-fit נקשר לפי מקום ברשימה, וכתובת
			     ריקה של מדיה שבורה הייתה מתנגשת עם עצמה -->
			{#each bannerPreviews as url, i (`${i}-${url}`)}
				<div class="mt-3">
					<div class="mb-1 flex flex-wrap items-center gap-2 text-xs">
						<span class="font-bold text-gray-400">תמונה {i + 1}</span>
						{#if i >= keptBanners.length}
							<span
								class="rounded-full border border-green-500/40 bg-green-500/10 px-2 py-0.5 font-bold text-green-300"
								>חדשה</span
							>
						{/if}
						<!-- התמונה הראשית: זו שתופיע כבאנר באריח שבדף הבית, תיפתח
						     ראשונה בגלריה ותישלח בשיתוף -->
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
						<!-- הסרה נקודתית — רק לתמונה שכבר שמורה. תמונה שנבחרה
						     עכשיו ויורדת עם "ניקוי הבחירה" שבשדה ההעלאה -->
						{#if i < keptBanners.length}
							<button
								type="button"
								onclick={() => removeBanner(keptBanners[i].id)}
								class="rounded-full border border-gray-700 px-2 py-0.5 font-bold text-gray-500 transition hover:border-red-500/50 hover:text-red-300"
							>
								✕ הסרה
							</button>
						{/if}
					</div>
					<ImageFitEditor
						src={url}
						bind:fit={bannerFits[i]}
						aspect="wide"
						label="תמונה {i + 1}"
						highlight={mainIndex === i}
					/>
				</div>
			{/each}
			{#if bannerPreviews.length > 1}
				<p class="mt-2 text-xs text-gray-500">
					התמונה הראשית היא שמופיעה באריח של העסק בדף הבית ובשיתוף.
				</p>
			{/if}
			{#if err('banners')}<p class="mt-1 text-xs text-red-400">{err('banners')}</p>{/if}
		</div>
		<!-- סרטון התדמית הוא נגן מוטמע בכרטיסייה, ולכן שדה משלו ולא שורה
		     ברשימת הקישורים — שם יושב ערוץ היוטיוב -->
		<div class="sm:col-span-2">
			<label class={LABEL} for="f-video">סרטון תדמית (קישור מחירות TV או מיוטיוב)</label>
			<input
				id="f-video"
				name="video"
				dir="ltr"
				placeholder="https://tv.gofreeil.com/video/…"
				maxlength="255"
				bind:value={f.video.value}
				class={INPUT}
			/>
			{#if f.video.value.trim() && !videoEmbed(f.video.value)}
				<p class="mt-1 text-xs text-amber-300">
					לא זיהינו סרטון בקישור הזה, ולכן הוא לא יוצג בכרטיסייה. הדביקו קישור לסרטון אחד (לא לערוץ)
					מחירות TV או מיוטיוב.
				</p>
			{/if}
			<p class="mt-1 text-xs text-gray-500">
				מוטמע כנגן בכרטיסייה. אין סרטון?
				<a href={TV_MY_VIDEOS} target="_blank" rel="noopener" class="text-blue-300 underline"
					>העלו בחינם לחירות TV</a
				>
				והדביקו כאן את הקישור. סרטון משם אפשר גם לשדר בכל ערוצי הרשת.
			</p>
			{#if biz.documentId}
				<div
					role="group"
					aria-label="העלאת סרטון מהמכשיר"
					class="mt-2 rounded-lg border border-dashed p-2 {vidDrag
						? 'border-blue-400 bg-blue-500/10'
						: 'border-gray-700'}"
					ondragover={(e) => {
						e.preventDefault();
						vidDrag = true;
					}}
					ondragleave={() => (vidDrag = false)}
					ondrop={(e) => {
						e.preventDefault();
						vidDrag = false;
						pickVideo(e.dataTransfer?.files?.[0]);
					}}
				>
					<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
						<label
							class="cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-blue-700 {vidBusy
								? 'pointer-events-none opacity-50'
								: ''}"
						>
							📤 העלאת סרטון מהמכשיר
							<input
								type="file"
								accept="video/*"
								class="hidden"
								disabled={vidBusy}
								onchange={(e) => {
									pickVideo(e.currentTarget.files?.[0]);
									e.currentTarget.value = '';
								}}
							/>
						</label>
						<label class="flex items-center gap-1.5 text-xs text-gray-300">
							<input type="checkbox" bind:checked={vidAir} disabled={vidBusy} />
							לבקש גם שידור בכל ערוצי חירות TV
						</label>
					</div>
					{#if vidMsg}
						<p role="status" class="mt-1.5 text-xs {vidErr ? 'text-amber-300' : 'text-green-300'}">
							{vidMsg}
							{#if vidErr && vidFile}
								<button
									type="button"
									class="font-bold text-blue-300 underline"
									onclick={() => pickVideo(vidFile)}>נסו שוב</button
								>
							{/if}
						</p>
					{/if}
				</div>
			{/if}
			{#if err('video')}<p class="mt-1 text-xs text-red-400">{err('video')}</p>{/if}
		</div>
		<!-- תעודות — מגירה נפרדת מהתמונות; בכרטיסייה הן מוצגות במגירה משלהן -->
		<details
			id="certs"
			bind:open={certsOpen}
			class="rounded-xl border border-gray-800 bg-gray-900/40 p-3 sm:col-span-2"
		>
			<summary class="cursor-pointer text-sm font-bold text-gray-300">
				📜 תעודות ורישיונות (עד {MAX_CERTIFICATES})
			</summary>
			<div class="mt-3">
				<span class="sr-only" id="lbl-certs">תעודות</span>
				{#each removedCertIds as id (id)}
					<input type="hidden" name="remove_certificate_ids" value={id} />
				{/each}
				{#if keptCerts.length}
					<div class="mb-2 flex flex-wrap gap-2">
						{#each keptCerts as c (c.id)}
							<div class="relative">
								<img
									src={mediaUrl(c)}
									alt="תעודה"
									loading="lazy"
									class="h-20 w-20 rounded-lg border border-gray-700 object-cover"
								/>
								<button
									type="button"
									onclick={() => (removedCertIds = [...removedCertIds, c.id])}
									aria-label="הסרת תעודה"
									class="absolute -end-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-red-600 text-xs text-white"
									>✕</button
								>
							</div>
						{/each}
					</div>
				{/if}
				{#if certSlotsLeft}
					<ImageDropField
						name="certificates"
						labelledBy="lbl-certs"
						multiple
						max={certSlotsLeft}
						hint="רישיון, כשרות, הסמכה — כל גודל, מוקטנת אוטומטית"
					/>
				{/if}
				{#if err('certificates')}<p class="mt-1 text-xs text-red-400">{err('certificates')}</p>{/if}
			</div>
		</details>
		<input type="hidden" name="media_fit" value={mediaFitJson} />
		{#if !logoPreview && !bannerPreviews.length}<NoImageNotice />{/if}
	</div>
</section>

<!-- קישורים -->
<section class={SECTION}>
	<h2 class="mb-4 font-bold text-gray-200">קישורים</h2>
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
		{#each LINK_FIELDS as [k, lbl, ph] (k)}
			<div>
				<label class={LABEL} for="f-{k}">{lbl}</label>
				<input
					id="f-{k}"
					name={k}
					dir="ltr"
					placeholder={ph}
					bind:value={linkFields[k].value}
					class={INPUT}
				/>
				{#if err(k)}<p class="mt-1 text-xs text-red-400">{err(k)}</p>{/if}
			</div>
		{/each}
	</div>
</section>
