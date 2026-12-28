<script>
	import { enhance } from '$app/forms';
	import { lang, translations } from '$lib/i18n';
	import { logout } from '$lib/auth';
	import { adminTiles } from '$lib/adminNav.js';
	import VisitorStatsCard from '$lib/components/VisitorStatsCard.svelte';
	import TenureBadge from '$lib/components/TenureBadge.svelte';
	import { earliestStamp } from '$lib/tenure.js';
	import AdCardPreview from '$lib/components/AdCardPreview.svelte';
	import SentList from '$lib/components/SentList.svelte';
	import MiniCalendar from '$lib/components/MiniCalendar.svelte';
	import FloorPanel from '$lib/components/FloorPanel.svelte';
	import { collapsibleFloor } from '$lib/actions/collapsibleFloor';
	import { shareLog } from '$lib/shareLog.js';
	import { onMount } from 'svelte';

	/** @type {{ data: any, form: any }} */
	let { data, form } = $props();
	const user = $derived(data.user);
	const businesses = $derived(data.myBusinesses ?? []);
	const ads = $derived(data.myAds ?? []);

	// תצוגה מקדימה של הפרסומת כפי שהיא מוצגת בטור (כמו במסך הניהול):
	// ריחוף על הכותרת (דסקטופ) = הכרטיס צף לידה; הקשה = מודאל עם הכרטיס
	/** @type {{ ad: any, x: number, y: number } | null} */
	let hoverAd = $state(null);
	/** @type {any} */
	let modalAd = $state(null);
	const PREVIEW_W = 144,
		PREVIEW_H = 490; // מידות הכרטיס האמיתי בטור (144px + יחס 144/450)
	/** @param {MouseEvent} e @param {any} a */
	function showAdPreview(e, a) {
		// מסך מגע - אין ריחוף אמיתי; ההקשה פותחת את המודאל במקום
		if (window.matchMedia('(hover: none)').matches) return;
		const r = /** @type {HTMLElement} */ (e.currentTarget).getBoundingClientRect();
		const y = Math.max(8, Math.min(window.innerHeight - PREVIEW_H - 8, r.top + r.height / 2 - PREVIEW_H / 2));
		const x = Math.max(8, r.left - PREVIEW_W - 16);
		hoverAd = { ad: a, x, y };
	}
	const mod = $derived(data.moderation);

	// ── הפרופיל שלי ─────────────────────────────────────────────
	// רשימת המשתמשים משותפת לכל אתרי יוצאים לחירות, ולכן שמירה לרשומה
	// ב-Strapi היא שינוי בכל האתרים. לכן אחרי עריכה נשאלת שאלת ההיקף:
	// "בכל האתרים" או "רק במדריך הזה" (דריסה מקומית ב-profileStore).
	const profile = $derived(
		data.myProfile ?? {
			name: data.user?.name ?? '',
			phone: '',
			scope: 'all',
			network: { name: '', phone: '' }
		}
	);
	let editing = $state(false);
	let askScope = $state(false);
	let fName = $state('');
	let fPhone = $state('');
	let savingScope = $state('');
	const dirty = $derived(
		fName.trim() !== (profile.name ?? '').trim() || fPhone.trim() !== (profile.phone ?? '').trim()
	);

	function startEdit() {
		fName = profile.name ?? '';
		fPhone = profile.phone ?? '';
		askScope = false;
		editing = true;
	}
	function cancelEdit() {
		editing = false;
		askScope = false;
	}

	// כרטיסיות שהמערכת זיהתה כשייכות למשתמש (טלפון/אימייל) ועדיין אין להן
	// בעלים רשום. השרת מכריע — כאן רק תצוגה וכפתור "דרוש בעלות".
	const matches = $derived(data.myMatches ?? []);
	let busyClaim = $state('');

	const fmtNum = new Intl.NumberFormat('he-IL');

	// הפריטים שממתינים לטיפול — אותו מספר שמוצג בבועה שעל האווטאר בהאדר
	// ובסרגל הניווט של /admin. מקור אחד (pendingCounts.js), בלי כפילות.
	const pendingCounts = $derived(
		data.pendingCounts ?? { businesses: 0, reviews: 0, reports: 0, ads: 0, total: 0 }
	);
	const pendingTotal = $derived(pendingCounts.total ?? 0);
	// כרטיסיות שמחכות שהמשתמש ידרוש אותן — נספרות באותה בועה, כי גם הן
	// "פריט שממתין לך". בקשה שכבר נשלחה מחכה לנו, לא לו.
	const openMatches = $derived(matches.filter((/** @type {any} */ m) => !m.claimStatus).length);
	const alertTotal = $derived(pendingTotal + openMatches);
	const alertAnchor = $derived(pendingTotal > 0 ? '#admin' : '#claims');

	// אריחי פאנל הניהול — אותה רשימה בדיוק שמוצגת כסרגל ניווט ב-/admin
	const tiles = $derived(adminTiles(Boolean(data.isAdmin), Boolean(data.superAdmin)));
	/** @param {any} item */
	const tileAlert = (item) => {
		const counts = /** @type {Record<string, number>} */ (pendingCounts);
		return item.alert ? (counts[item.alert] ?? 0) : 0;
	};
	/** רמז עדין (התאמות מערכת) — רק כשאין התראה אדומה על האריח. @param {any} item */
	const tileSoft = (item) => {
		const counts = /** @type {Record<string, number>} */ (pendingCounts);
		return item.soft ? (counts[item.soft] ?? 0) : 0;
	};
	/** @param {any} item */
	const tileCount = (item) => (item.count === 'all' ? (data.businessesTotal ?? 0) : 0);

	// סיכום הנתונים של הנכסים שלי — מוצג לכל משתמש שיש לו כרטיסייה או מודעה
	const totals = $derived(data.myTotals ?? {});
	const hasAssets = $derived(businesses.length > 0 || ads.length > 0);

	let currentLang = $state('he');
	lang.subscribe((v) => (currentLang = v));
	const t = $derived(/** @type {any} */ (translations)[currentLang] || translations.he);

	const initial = $derived((profile.name || user?.name || '?').trim().charAt(0).toUpperCase());
	// תמונת הפרופיל לא נטענה (קישור שפג / חסום) → חוזרים לאות הראשונה
	let avatarBroken = $state(false);

	// הוותק של המשתמש נמדד מהכרטיסייה הוותיקה שלו ולא מיום ההרשמה: הכרטיסייה
	// קדמה לחשבון (ראו tenure.js). הכרטיסיות שממתינות לאישור נספרות גם הן —
	// הוותק מתחיל בהעלאה, לא באישור.
	const tenureSince = $derived(
		earliestStamp(businesses.map((/** @type {any} */ b) => b.joined_at))
	);

	// קיצורי הניהול ב"הפרסומות שלי" — כפתורים קטנים זה לצד זה, בשלוש גוונים:
	// ok (אשר/חדש/המשך), ghost (השהה/הורד/צפה), danger (דחה)
	const AD_BTN = 'rounded-full border px-2.5 py-1 text-xs font-black whitespace-nowrap transition';
	const AD_BTN_OK =
		AD_BTN +
		' border-green-300 bg-green-50 text-green-700 hover:bg-green-100 dark:border-green-700 dark:bg-green-900/40 dark:text-green-300 dark:hover:bg-green-900/60';
	const AD_BTN_GHOST =
		AD_BTN +
		' border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700';
	const AD_BTN_DANGER =
		AD_BTN +
		' border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-700 dark:bg-red-900/40 dark:text-red-300 dark:hover:bg-red-900/60';

	const LOCALE = /** @type {Record<string,string>} */ ({ he: 'he-IL', en: 'en-US', ru: 'ru-RU' });
	/** @param {string} iso */
	const fmtDate = (iso) => {
		if (!iso) return '';
		try {
			return new Date(iso).toLocaleDateString(LOCALE[currentLang] || 'he-IL', {
				day: '2-digit',
				month: '2-digit',
				year: '2-digit'
			});
		} catch {
			return '';
		}
	};

	// pill הסטטוס של כרטיסייה/מודעה — תווית מתורגמת + צבע קבוע (Tailwind לא תופס מחרוזות דינמיות)
	const STATUS_KEY = /** @type {Record<string,string>} */ ({
		pending: 'bizStatusPending',
		approved: 'bizStatusApproved',
		rejected: 'bizStatusRejected',
		frozen: 'bizStatusFrozen'
	});
	const STATUS_CLS = /** @type {Record<string,string>} */ ({
		pending:
			'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-500/30',
		approved:
			'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-500/30',
		rejected:
			'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-500/30',
		frozen:
			'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600/40'
	});
	/** @param {string} st */
	const statusLabel = (st) => t[STATUS_KEY[st] || 'bizStatusPending'] || st;
	/** @param {string} st */
	const statusCls = (st) => STATUS_CLS[st] || STATUS_CLS.pending;

	// "למי שלחתי" — הטבלה, התזכורות והסנכרון חיים ב-SentList.svelte.
	// הטבלה מוצגת תמיד למי שיכול לשלוח (בעל כרטיסייה / אדמין), גם ריקה,
	// כדי שיידע איפה הרשימה תופיע; למי שלא יכול לשלוח היא לא נחוצה.
	const canShare = $derived(Boolean(data.isAdmin) || businesses.length > 0);

	// ── פאנל ניהול: אריח לכל קומה בדף, עם סיכום קצר ─────────────────
	// רשימת "למי שלחתי" נשמרת ב-localStorage ונקראת רק אחרי ההרכבה, כמו ב-SentList,
	// כדי שהשרת והלקוח לא ירנדרו תוכן שונה.
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const sentCount = $derived(mounted ? $shareLog.length : 0);
	const sentDue = $derived(
		mounted ? $shareLog.filter((e) => e.remindAt > 0 && e.remindAt <= Date.now()).length : 0
	);

	/** סדר האריחים = סדר הקומות בדף; כל קומה מופיעה רק כשהיא קיימת למשתמש הזה. */
	const floors = $derived.by(() => {
		/** @type {{ id: string, icon: string, title: string, summary: string, alert?: number }[]} */
		// "הפרטים שלי" אינו אריח: הפרטים והטלפון מוצגים בכרטיס הזהות שהפאנל חי בתוכו
		const list = [];
		if (matches.length) {
			list.push({
				id: 'claims',
				icon: '🪪',
				title: 'כרטיסיות שלך',
				summary: openMatches > 0 ? `${openMatches} לדרישה` : `${matches.length} ממתין לאישור`,
				alert: openMatches
			});
		}
		if (mod) {
			list.push({
				id: 'admin',
				icon: '🛡️',
				title: 'ניהול ומודרציה',
				summary: pendingTotal > 0 ? `${pendingTotal} ממתינים` : 'הכול טופל 🎉',
				alert: pendingTotal
			});
		}
		if (hasAssets) {
			const parts = [];
			if (businesses.length) parts.push(`${fmtNum.format(totals.views ?? 0)} צפיות`);
			if (ads.length) parts.push(`${fmtNum.format(totals.adImpressions ?? 0)} חשיפות`);
			list.push({ id: 'stats', icon: '📊', title: 'הנתונים שלי', summary: parts.join(' · ') });
		}
		if (canShare || sentCount > 0) {
			list.push({
				id: 'sent',
				icon: '📤',
				title: 'למי שלחתי',
				summary: !sentCount
					? 'אין עדיין'
					: `${sentCount} נשלחו${sentDue > 0 ? ` · ${sentDue} לחזור אליהם` : ''}`,
				alert: sentDue
			});
		}
		list.push({ id: 'calendar', icon: '📅', title: 'היומן שלי', summary: 'הערות ותזכורות' });
		const pendingAds = ads.filter((/** @type {any} */ a) => a.status === 'pending').length;
		const liveAds = ads.filter((/** @type {any} */ a) => a.live).length;
		list.push({
			id: 'ads',
			icon: '📢',
			title: 'המודעות שלי',
			summary: !ads.length
				? 'אין עדיין'
				: `${ads.length} · ${pendingAds > 0 ? `${pendingAds} ממתינות` : `${liveAds} באוויר`}`
		});
		const pendingBiz = businesses.filter((/** @type {any} */ b) => b.status === 'pending').length;
		list.push({
			id: 'businesses',
			icon: '🏪',
			title: 'העסקים שלי',
			summary: !businesses.length
				? 'אין עדיין'
				: `${businesses.length}${pendingBiz > 0 ? ` · ${pendingBiz} ממתינים` : ''}`
		});
		return list;
	});

	// סיבות דיווח — בתקציר המודרציה (עברית בלבד, כמו פאנל הניהול)
	const REASON_HE = /** @type {Record<string,string>} */ ({
		no_discount: 'לא נתן את ההטבה',
		cash_refused: 'סירב למזומן',
		ethics: 'הפרת הקוד האתי',
		other: 'אחר'
	});
</script>

<svelte:head>
	<title>{t.myArea} - {t.title}</title>
</svelte:head>

<div class="mx-auto flex min-h-[70vh] max-w-3xl flex-col gap-4 px-4 py-6">
	<!-- חזרה למדריך — בראש העמוד, מעל כרטיס הזהות -->
	<a
		href="/"
		class="-mb-1 w-full text-sm font-bold text-blue-700 transition hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-100"
	>
		→ {t.backToDirectory}
	</a>

	<!-- כרטיס הזהות — שורת זהות אחת (אווטאר, שם, אימייל, התנתקות), ומתחתיה
	     הטלפון והקיצורים. הכל דחוס: זהו כרטיס פרטים, לא באנר. -->
	<div
		id="me"
		class="relative w-full overflow-hidden rounded-2xl border border-gray-100 bg-white p-3 shadow-xl dark:border-gray-700 dark:bg-gray-800"
	>
		<!-- פס צבע דק בראש הכרטיס -->
		<div
			class="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-blue-500 via-purple-500 to-pink-500"
			aria-hidden="true"
		></div>

		<!-- אווטאר + שם בשורה אחת (האימייל לא מוצג — הוא מזהה החשבון ואין בו צורך
		     כאן). כשיש פריטים שממתינים לטיפול (אדמין) — בועה אדומה ממוספרת בפינה,
		     אותו מספר שמופיע על האווטאר בהאדר. -->
		<div class="flex items-center gap-2.5">
			<div class="relative h-11 w-11 flex-shrink-0">
				<!-- תמונת הפרופיל אם יש (ואם נטענה); אחרת האות הראשונה של השם -->
				{#if user?.avatar && !avatarBroken}
					<img
						src={user.avatar}
						alt=""
						width="44"
						height="44"
						decoding="async"
						referrerpolicy="no-referrer"
						onerror={() => (avatarBroken = true)}
						class="h-11 w-11 rounded-full object-cover shadow-md ring-2 ring-white dark:ring-gray-700"
					/>
				{:else}
					<div
						class="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-purple-600 text-lg font-bold text-white shadow-md"
						aria-hidden="true"
					>
						{initial}
					</div>
				{/if}
				{#if alertTotal > 0}
					<a
						href={alertAnchor}
						class="absolute -top-1.5 -left-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] leading-none font-black text-white shadow-lg ring-2 ring-white transition hover:bg-red-500 dark:ring-gray-800"
						title="{alertTotal} פריטים ממתינים לטיפול"
					>
						<span class="sr-only">פריטים ממתינים לטיפול: </span>{alertTotal}
					</a>
				{/if}
			</div>
			<div class="min-w-0 flex-1">
				<h1 class="truncate text-xl font-extrabold text-gray-900 dark:text-gray-100">
					{profile.name || user?.name}
				</h1>
				<!-- הוותק שלי — אותו תג שמוצג למבקרים בכרטיסייה, כאן על המשתמש
				     עצמו. מי שאין לו כרטיסייה עדיין אין לו ותק, ואין שורה ריקה. -->
				{#if tenureSince}
					<div class="mt-0.5"><TenureBadge since={tenureSince} size="sm" /></div>
				{/if}
			</div>
			<div class="flex flex-shrink-0 flex-col items-stretch gap-1">
				<!-- עריכת פרטים (שם וטלפון) — הטלפון עצמו לא מוצג בכרטיס -->
				{#if !editing}
					<button
						type="button"
						onclick={startEdit}
						class="rounded-full bg-blue-600 px-3 py-1 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
					>
						✏️ {t.profileEdit}
					</button>
				{/if}
				<!-- התנתקות — פעולה שולית: מסגרת דקה וטקסט אפור, בלי מילוי אדום;
				     האדום מופיע רק במעבר עכבר. -->
				<button
					type="button"
					onclick={logout}
					class="rounded-full border border-gray-300 px-3 py-1 text-xs font-medium text-gray-500 transition hover:border-red-400 hover:text-red-600 dark:border-gray-600 dark:text-gray-400 dark:hover:border-red-400 dark:hover:text-red-400"
				>
					{t.logout}
				</button>
			</div>
		</div>
		<!-- התראות לטלפון במכשיר הזה (push-client.js) -->
		<gf-push style="margin-top:10px"></gf-push>

		<!-- הפרטים שלי — שם תצוגה וטלפון. שני מפתחות הזיהוי של בעל כרטיסייה
		     הם האימייל והטלפון: האימייל מגיע מההתחברות ואינו ניתן לעריכה (הוא
		     מזהה החשבון), ואת הטלפון המשתמש מוסיף כאן — וברגע שהוא נשמר המערכת
		     מחפשת כרטיסיות תואמות. אין אימות SMS, ולכן המספר רק *מציע* התאמה;
		     הבעלות עצמה ניתנת באישור אדמין. -->
		{#if !editing}
			<!-- השינוי נשמר רק כאן — מזכירים לו שברשת יש לו פרטים אחרים,
			     ומאפשרים להחיל בכל האתרים בלחיצה אחת בלי לערוך שוב. -->
			{#if profile.scope === 'site'}
				<form method="POST" action="?/saveProfile" use:enhance class="mt-2">
					<input type="hidden" name="name" value={profile.name} />
					<input type="hidden" name="phone" value={profile.phone} />
					<input type="hidden" name="scope" value="all" />
					<div
						class="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-gray-300 px-3 py-2 dark:border-gray-600"
					>
						<span class="min-w-0 flex-1 text-[11px] leading-tight text-gray-500 dark:text-gray-400">
							{t.profileLocalOnly}
						</span>
						<button
							class="flex-shrink-0 rounded-full border border-gray-300 px-3 py-1 text-[11px] font-bold text-gray-700 transition hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
						>
							{t.profileApplyEverywhere}
						</button>
					</div>
				</form>
			{/if}
		{:else}
			<form
				method="POST"
				action="?/saveProfile"
				use:enhance={({ submitter }) => {
					savingScope = submitter?.getAttribute('value') ?? '';
					return async ({ result, update }) => {
						await update({ reset: false });
						savingScope = '';
						if (result.type === 'success') {
							editing = false;
							askScope = false;
						}
					};
				}}
				class="mt-3 space-y-2"
			>
				<div class="flex items-center gap-2">
					<label
						for="my-name"
						class="w-20 flex-shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400"
					>
						{t.profileName}
					</label>
					<input
						id="my-name"
						name="name"
						type="text"
						required
						minlength="2"
						maxlength="60"
						bind:value={fName}
						class="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm font-bold text-gray-900 dark:border-gray-600 dark:bg-gray-700/40 dark:text-gray-100"
					/>
				</div>
				<div class="flex items-center gap-2">
					<label
						for="my-phone"
						class="w-20 flex-shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400"
					>
						{t.myPhone}
					</label>
					<input
						id="my-phone"
						name="phone"
						type="tel"
						dir="ltr"
						bind:value={fPhone}
						placeholder={t.myPhonePlaceholder}
						class="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm font-bold text-gray-900 dark:border-gray-600 dark:bg-gray-700/40 dark:text-gray-100"
					/>
				</div>
				<!-- האימייל מזהה את החשבון בכל אתרי הרשת; שינוי שלו היה מנתק את
				     המשתמש מהכרטיסיות שלו, ולכן הוא מוצג בלבד. -->
				<div class="flex items-center gap-2">
					<span class="w-20 flex-shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400">
						{t.profileEmail}
					</span>
					<span class="min-w-0 flex-1 truncate text-sm text-gray-500 dark:text-gray-400" dir="ltr">
						{user?.email}
					</span>
					<span class="flex-shrink-0 text-[11px] text-gray-400 dark:text-gray-500">
						{t.profileEmailLocked}
					</span>
				</div>
				<p class="text-[11px] leading-tight text-gray-400 dark:text-gray-500">{t.myPhoneHint}</p>

				{#if form?.profileError}
					<p class="text-xs font-bold text-red-600 dark:text-red-400">{form.profileError}</p>
				{/if}

				{#if !askScope}
					<div class="flex items-center gap-2">
						<button
							type="button"
							disabled={!dirty}
							onclick={() => (askScope = true)}
							class="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-blue-700 disabled:opacity-40"
						>
							{t.myPhoneSave}
						</button>
						<button
							type="button"
							onclick={cancelEdit}
							class="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-600 transition hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
						>
							{t.cancel}
						</button>
					</div>
				{:else}
					<!-- שאלת ההיקף — החשבון משותף לכל אתרי יוצאים לחירות, ולכן
					     השמירה חייבת לדעת לאן היא הולכת. ברירת המחדל המומלצת היא
					     "בכל האתרים": זה אותו אדם, ופרטים סותרים בין האתרים הם
					     בדיוק מה שמשבש את זיהוי הכרטיסיות. -->
					<div
						class="rounded-xl border border-blue-200 bg-blue-50 p-3 dark:border-blue-500/30 dark:bg-blue-900/20"
					>
						<p class="text-xs font-extrabold text-blue-900 dark:text-blue-100">
							{t.profileScopeAsk}
						</p>
						<p class="mt-0.5 text-[11px] leading-tight text-blue-800/80 dark:text-blue-200/70">
							{t.profileScopeHint}
						</p>
						<div class="mt-2 flex flex-wrap gap-2">
							<button
								name="scope"
								value="all"
								disabled={Boolean(savingScope)}
								class="rounded-full bg-blue-600 px-4 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-40"
							>
								{savingScope === 'all' ? '…' : t.profileScopeAll}
							</button>
							<button
								name="scope"
								value="site"
								disabled={Boolean(savingScope)}
								class="rounded-full border border-blue-300 bg-white px-4 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-50 disabled:opacity-40 dark:border-blue-500/40 dark:bg-gray-800 dark:text-blue-300 dark:hover:bg-blue-900/30"
							>
								{savingScope === 'site' ? '…' : t.profileScopeSite}
							</button>
							<button
								type="button"
								onclick={() => (askScope = false)}
								class="rounded-full px-3 py-1.5 text-xs font-bold text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
							>
								{t.cancel}
							</button>
						</div>
					</div>
				{/if}
			</form>
		{/if}

		<!-- אחרי שמירה: מה נשמר ולאן, ומיד — אם הפרטים החדשים חשפו כרטיסייה
		     קיימת באתר, אומרים את זה כאן ומצביעים על המדור שבו דורשים אותה. -->
		{#if form?.profileSaved}
			<p class="mt-2 text-xs font-bold text-green-600 dark:text-green-400">
				✓ {form.profileScope === 'all' ? t.profileSavedAll : t.profileSavedSite}
			</p>
			{#if form.matchesFound > 0}
				<a
					href="#claims"
					class="mt-1 block rounded-lg bg-amber-100 px-3 py-2 text-xs font-extrabold text-amber-900 transition hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
				>
					🪪 {t.profileMatchFound.replace('{n}', String(form.matchesFound))}
				</a>
			{/if}
		{/if}

		<!-- פאנל ניהול — מאוחד לכרטיס הזהות: סיכום קצר של כל קומה בדף; לחיצה גוללת אליה -->
		<FloorPanel {floors} />
	</div>

	<!-- כרטיסיות שנראות שלך — הכרטיסיות שהוזרמו בייבוא נוצרו בלי בעלים,
	     והמערכת מזהה אותן לפי הטלפון או האימייל של המשתמש. זו הצעה בלבד:
	     הבעלות (וזכות העריכה) ניתנת רק אחרי אישור אדמין.
	     id="claims" הוא העוגן שאליו מוביל הקישור מהבועה שעל האווטאר. -->
	{#if matches.length}
		<section
			id="claims"
			use:collapsibleFloor
			class="w-full rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 to-yellow-100/70 p-5 shadow-lg ring-4 shadow-amber-500/20 ring-amber-400/15 dark:border-amber-400/60 dark:from-amber-950/40 dark:to-yellow-900/20 dark:shadow-amber-500/10"
		>
			<h2 class="flex items-center gap-2 text-lg font-extrabold text-amber-900 dark:text-amber-100">
				🪪 {t.matchesTitle}
				<span
					class="rounded-full bg-amber-400/30 px-2 py-0.5 text-sm font-bold text-amber-800 dark:bg-amber-400/20 dark:text-amber-200"
					>{matches.length}</span
				>
			</h2>
			<p class="mt-1 text-xs font-medium text-amber-800/90 dark:text-amber-200/80">
				{t.matchesHint}
			</p>

			{#if form?.claimError}
				<p class="mt-2 text-sm font-bold text-red-600 dark:text-red-400">{form.claimError}</p>
			{/if}

			<ul class="mt-4 space-y-2">
				{#each matches as m (m.documentId)}
					<li
						class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-200/80 bg-white p-3 dark:border-amber-500/20 dark:bg-gray-900/60"
					>
						<div class="min-w-0 flex-1">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="truncate font-bold text-gray-900 dark:text-gray-100">{m.name}</h3>
								<span
									class="rounded-full border px-2 py-0.5 text-[11px] font-bold {statusCls(
										m.status
									)}"
								>
									{m.status === 'approved' ? t.matchesLive : statusLabel(m.status)}
								</span>
							</div>
							<p class="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
								{m.category || '—'}{m.city ? ' · ' + m.city : ''}
							</p>
						</div>

						<a
							href="/business/{m.documentId}"
							class="text-xs font-bold text-amber-700 hover:underline dark:text-amber-300"
						>
							{t.matchesOpenPage}
						</a>

						{#if m.claimStatus === 'pending'}
							<span
								class="rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 dark:border-blue-500/30 dark:bg-blue-900/30 dark:text-blue-300"
							>
								⏳ {t.matchesPending}
							</span>
							<p class="w-full text-xs text-gray-600 dark:text-gray-300">{t.matchesPendingHint}</p>
						{:else}
							<form
								method="POST"
								action="?/claim"
								use:enhance={() => {
									busyClaim = m.documentId;
									return async ({ update }) => {
										await update({ reset: false });
										busyClaim = '';
									};
								}}
							>
								<input type="hidden" name="documentId" value={m.documentId} />
								<button
									disabled={busyClaim === m.documentId}
									class="rounded-full bg-gradient-to-r from-amber-500 to-yellow-500 px-4 py-1.5 text-xs font-extrabold text-amber-950 shadow-sm shadow-amber-500/40 transition hover:scale-[1.02] disabled:opacity-40"
								>
									{busyClaim === m.documentId ? '…' : t.matchesClaim}
								</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<!-- פאנל הניהול — פרוס כאן, בלי להיכנס ל-/admin. id="admin" הוא העוגן
	     שאליו מוביל הקישור מהבועה שעל האווטאר (/profile#admin). -->
	{#if mod}
		<section
			id="admin"
			use:collapsibleFloor
			class="w-full rounded-2xl border border-amber-200 bg-amber-50/50 p-5 dark:border-amber-700/40 dark:bg-amber-950/20"
		>
			<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
				<h2 class="flex items-center gap-2 text-xl font-extrabold text-gray-900 dark:text-gray-100">
					🛡️ ניהול ומודרציה
					<span
						class="rounded-full border px-2.5 py-0.5 text-xs font-bold {data.superAdmin
							? 'border-amber-400 bg-amber-100 text-amber-800 dark:border-amber-500/40 dark:bg-amber-900/40 dark:text-amber-300'
							: 'border-blue-300 bg-blue-100 text-blue-700 dark:border-blue-500/40 dark:bg-blue-900/40 dark:text-blue-300'}"
					>
						{data.superAdmin ? '👑 סופר-אדמין' : 'אדמין'}
					</span>
				</h2>
				<a href="/admin" class="text-base font-bold text-blue-600 hover:underline dark:text-blue-400">
					לפאנל המלא ←
				</a>
			</div>

			<!-- אריחי המסכים — אותה רשימה בדיוק שמופיעה כסרגל ניווט ב-/admin.
			     הבועה האדומה על אריח = פריטים שממתינים לטיפול באותו מסך. רק עסקים,
			     בעלות ופרסומות נספרים במספר שעל תמונת הפרופיל ובהאדר; ביקורות
			     ודיווחים — על האריח בלבד. בועה תכולה = התאמות מערכת (רמז, לא התראה). -->
			<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
				{#each tiles as tile (tile.href)}
					{@const alert = tileAlert(tile)}
					{@const soft = tileSoft(tile)}
					{@const count = tileCount(tile)}
					<a
						href={tile.href}
						class="relative flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-3.5 py-3 transition hover:border-blue-300 hover:shadow-sm dark:border-gray-700 dark:bg-gray-800/60 dark:hover:border-blue-500/40"
					>
						{#if alert > 0}
							<span
								class="absolute -top-2 -left-2 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs leading-none font-black text-white shadow-lg ring-2 ring-amber-50 dark:ring-amber-950"
							>
								<span class="sr-only">ממתינים לטיפול: </span>{alert}
							</span>
						{:else if soft > 0}
							<span
								class="absolute -top-2 -left-2 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-sky-300 px-1.5 text-xs leading-none font-bold text-sky-950 ring-2 ring-amber-50 dark:ring-amber-950"
							>
								<span class="sr-only">התאמות שהמערכת מצאה: </span>{soft}
							</span>
						{/if}
						<span class="text-2xl" aria-hidden="true">{tile.icon}</span>
						<span class="min-w-0">
							<span class="block truncate text-base font-bold text-gray-900 dark:text-gray-100">
								{tile.title}
							</span>
							<!-- המונה משולב בתחילת שורת התיאור, באותו פונט ובאותו צבע —
							     בתחילתה ולא בסופה, כדי שה-truncate לא יבלע אותו במסכים צרים -->
							<span class="block truncate text-sm text-gray-500 dark:text-gray-400">
								{count > 0 ? `${count} · ` : ''}{tile.desc}
							</span>
						</span>
					</a>
				{/each}
			</div>

			<!-- סטטיסטיקת הכניסות — פרוסה כאן, וכל הכרטיס קישור לפירוט המלא -->
			<div class="mt-3">
				<VisitorStatsCard
					months={data.gaMonths}
					updatedAt={data.gaUpdatedAt}
					configured={data.gaConfigured}
					nested
					href="/admin/stats"
				/>
			</div>

			<!-- הפריטים האחרונים מכל סוג -->
			{#if mod.businesses.count === 0 && mod.reviews.count === 0 && mod.reports.count === 0}
				<p class="mt-4 text-center text-base text-gray-500 dark:text-gray-400">
					אין פריטים שממתינים לטיפול 🎉
				</p>
			{:else}
				<div class="mt-4 space-y-4">
					{#if mod.businesses.count}
						<div>
							<h3 class="mb-2 text-base font-bold text-gray-700 dark:text-gray-300">
								עסקים חדשים שממתינים לאישור
							</h3>
							<ul class="space-y-1.5">
								{#each mod.businesses.items as b (b.documentId)}
									<li
										class="flex flex-wrap items-center gap-x-2 rounded-lg bg-white px-3 py-2 text-base dark:bg-gray-800/60"
									>
										<a
											href="/admin/business/{b.documentId}"
											class="font-bold text-gray-900 hover:text-blue-600 dark:text-gray-100 dark:hover:text-blue-400"
										>
											{b.name}
										</a>
										<span class="text-sm text-gray-500 dark:text-gray-400">
											{b.category || 'ללא קטגוריה'} · {b.contact_name || '—'} · {b.phone || '—'} · {fmtDate(
												b.createdAt
											)}
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if mod.reviews.count}
						<div>
							<h3 class="mb-2 text-base font-bold text-gray-700 dark:text-gray-300">
								ביקורות שממתינות לאישור
							</h3>
							<ul class="space-y-1.5">
								{#each mod.reviews.items as r (r.documentId)}
									<li
										class="flex flex-wrap items-center gap-x-2 rounded-lg bg-white px-3 py-2 text-base dark:bg-gray-800/60"
									>
										<span class="font-bold text-gray-900 dark:text-gray-100">
											{r.business || 'עסק לא ידוע'}
										</span>
										<span class="text-amber-500" dir="ltr">
											{'★'.repeat(Math.max(0, Math.min(5, r.rating)))}
										</span>
										<span class="text-sm text-gray-500 dark:text-gray-400">
											{r.title || r.author || 'אנונימי'} · {fmtDate(r.createdAt)}
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if mod.reports.count}
						<div>
							<h3 class="mb-2 text-base font-bold text-gray-700 dark:text-gray-300">
								דיווחים פתוחים
							</h3>
							<ul class="space-y-1.5">
								{#each mod.reports.items as r (r.documentId)}
									<li
										class="flex flex-wrap items-center gap-x-2 rounded-lg bg-white px-3 py-2 text-base dark:bg-gray-800/60"
									>
										<span class="font-bold text-gray-900 dark:text-gray-100"
											>{r.business || '—'}</span
										>
										<span class="text-sm font-bold text-red-600 dark:text-red-400">
											{REASON_HE[r.reason] || r.reason}
										</span>
										<span class="text-sm text-gray-500 dark:text-gray-400">
											{r.reporter || 'אנונימי'} · {fmtDate(r.createdAt)}
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}
				</div>
			{/if}
		</section>
	{/if}

	<!-- הנתונים שלי — סטטיסטיקה על הנכסים של המשתמש עצמו (כרטיסיות ומודעות).
	     מוצג לכל בעל נכס, גם למי שאינו אדמין. -->
	{#if hasAssets}
		<section
			id="stats"
			use:collapsibleFloor
			class="w-full rounded-2xl border border-blue-100 bg-blue-50/40 p-5 dark:border-blue-500/20 dark:bg-blue-950/20"
		>
			<h2 class="flex items-center gap-2 text-lg font-extrabold text-gray-900 dark:text-gray-100">
				📊 {t.myStats}
			</h2>
			<p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t.myStatsHint}</p>

			<div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
				{#if businesses.length}
					<div
						class="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60"
					>
						<div class="text-2xl font-extrabold text-blue-600 dark:text-blue-400">
							{fmtNum.format(totals.views ?? 0)}
						</div>
						<div class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t.statsViews}</div>
					</div>
					<div
						class="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60"
					>
						<div class="text-2xl font-extrabold text-green-600 dark:text-green-400">
							{fmtNum.format(totals.reveals ?? 0)}
						</div>
						<div class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t.statsReveals}</div>
					</div>
					<div
						class="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60"
					>
						<div class="text-2xl font-extrabold text-amber-600 dark:text-amber-400">
							{fmtNum.format(totals.reviews ?? 0)}
						</div>
						<div class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t.statsReviews}</div>
					</div>
				{/if}
				{#if ads.length}
					<div
						class="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60"
					>
						<div class="text-2xl font-extrabold text-gray-900 dark:text-gray-100">
							{fmtNum.format(totals.adImpressions ?? 0)}
						</div>
						<div class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t.statsImpressions}</div>
					</div>
					<div
						class="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60"
					>
						<div class="text-2xl font-extrabold text-purple-600 dark:text-purple-400">
							{fmtNum.format(totals.adClicks ?? 0)}
						</div>
						<div class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t.statsClicks}</div>
					</div>
					<div
						class="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60"
					>
						<div class="text-2xl font-extrabold text-green-600 dark:text-green-400">
							{fmtNum.format(totals.adLeads ?? 0)}
						</div>
						<div class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t.statsLeads}</div>
					</div>
				{/if}
			</div>
		</section>
	{/if}

	<!-- למי שלחתי — כל מי שקיבל ממני כרטיס עסק דרך השיתוף החכם, עם תזכורות
	     למעקב. נשמר בחשבון — מכל מכשיר רואים אותו דבר. -->
	<a
		href="/manage"
		class="my-3 flex items-center justify-between gap-2 rounded-2xl border border-blue-500/40 bg-blue-950/40 px-4 py-3 font-bold text-blue-200 hover:bg-blue-900/40"
	>
		<span>💼 ניהול העסק: לקוחות, ספקים, משימות וכספים</span>
		<span aria-hidden="true">←</span>
	</a>

	<SentList {canShare} lang={currentLang} {t} />

	<!-- היומן שלי — הערות לפי יום (נשמרות בחשבון), התזכורות מהטבלה, ויומן גוגל -->
	<MiniCalendar lang={currentLang} email={user?.email || ''} />

	<!-- המודעות שלי -->
	<section
		id="ads"
		use:collapsibleFloor
		class="w-full rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800"
	>
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-lg font-extrabold text-gray-900 dark:text-gray-100">
				{t.myAds}
				{#if ads.length}
					<span class="text-sm font-bold text-gray-400">({ads.length})</span>
				{/if}
			</h2>
			<a
				href="/advertise/builder"
				class="text-sm font-bold text-blue-600 hover:underline dark:text-blue-400"
			>
				+ {t.newAd}
			</a>
		</div>

		<!-- תוצאת קיצורי הניהול (אשר/דחה/השהה/...) -->
		{#if form?.message}
			<p class="mb-3 text-sm font-bold text-green-600 dark:text-green-400">{form.message}</p>
		{/if}
		{#if form?.error}
			<p class="mb-3 text-sm font-bold text-red-600 dark:text-red-400">{form.error}</p>
		{/if}

		{#if ads.length === 0}
			<p class="py-6 text-center text-sm text-gray-500 dark:text-gray-400">{t.myAdsEmpty}</p>
		{:else}
			<!-- תצוגה מקדימה צפה בריחוף על הכותרת (דסקטופ בלבד) -->
			{#if hoverAd}
				<div
					class="pointer-events-none fixed z-40 hidden drop-shadow-2xl md:block"
					style="left:{hoverAd.x}px; top:{hoverAd.y}px"
				>
					<AdCardPreview ad={hoverAd.ad} />
				</div>
			{/if}
			<!-- מודאל תצוגה מקדימה בהקשה על הכותרת (נייד ודסקטופ) -->
			{#if modalAd}
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
				<div
					class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4"
					role="presentation"
					onclick={() => (modalAd = null)}
				>
					<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
					<div
						class="my-auto flex flex-col items-center gap-3"
						role="dialog"
						aria-modal="true"
						aria-label="תצוגה מקדימה של הפרסומת"
						tabindex="-1"
						onclick={(e) => e.stopPropagation()}
					>
						<AdCardPreview ad={modalAd} />
						<div class="flex items-center gap-2">
							{#if modalAd.live}
								<a href="/ads/{modalAd.id}" target="_blank" class={AD_BTN_GHOST}>👁 {t.viewAd}</a>
							{/if}
							<button type="button" class={AD_BTN_GHOST} onclick={() => (modalAd = null)}>✕</button>
						</div>
					</div>
				</div>
			{/if}
			<ul class="space-y-2">
				{#each ads as a (a.id)}
					<li
						class="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 p-3 dark:border-gray-700"
					>
						<button
							type="button"
							class="cursor-pointer text-right font-bold text-gray-900 underline decoration-dotted underline-offset-4 hover:text-amber-600 dark:text-gray-100 dark:hover:text-amber-300"
							onmouseenter={(e) => showAdPreview(e, { ...a.card, id: a.id })}
							onmouseleave={() => (hoverAd = null)}
							onclick={() => {
								hoverAd = null;
								modalAd = { ...a.card, id: a.id, live: a.live };
							}}
							title="תצוגה מקדימה של הפרסומת כפי שהיא מוצגת באתר">{a.title || '—'}</button
						>
						<span
							class="rounded-full border px-2 py-0.5 text-[11px] font-bold {statusCls(a.status)}"
						>
							{statusLabel(a.status)}
						</span>
						<span class="text-xs text-gray-500 dark:text-gray-400">
							{t.submittedOn}
							{fmtDate(a.submittedAt)}
							{#if a.status === 'approved' && a.expiresAt}
								· {t.activeUntil}
								{fmtDate(a.expiresAt)}
							{/if}
							<!-- רק כל עוד ממתינה: אחרי האישור היא כבר *במקום* הישנה, לא "עדכון ל" -->
							{#if a.status === 'pending' && a.replacesTitle}
								· עדכון ל"{a.replacesTitle}"
							{/if}
						</span>
						{#if a.status === 'rejected' && a.rejectionReason}
							<span class="w-full text-xs text-red-600 dark:text-red-400">{a.rejectionReason}</span>
						{/if}
						<!-- מדדי המודעה — נמדדים בצד הלקוח (ראו $lib/adTrack.js) -->
						<span
							class="flex w-full flex-wrap items-center gap-x-3 text-xs text-gray-500 dark:text-gray-400"
						>
							<span>
								{t.statsImpressions}
								<b class="font-black text-gray-900 tabular-nums dark:text-gray-100"
									>{fmtNum.format(a.stats.impressions)}</b
								>
							</span>
							<span>
								{t.statsClicks}
								<b class="font-black text-gray-900 tabular-nums dark:text-gray-100"
									>{fmtNum.format(a.stats.clicks)}</b
								>
							</span>
							<span>
								{t.statsLanding}
								<b class="font-black text-gray-900 tabular-nums dark:text-gray-100"
									>{fmtNum.format(a.stats.landing)}</b
								>
							</span>
							<span>
								{t.statsLeads}
								<b class="font-black text-green-600 tabular-nums dark:text-green-400"
									>{fmtNum.format(a.stats.leads)}</b
								>
							</span>
						</span>
						<span class="ms-auto flex flex-wrap items-center justify-end gap-1.5">
							<!-- קיצורי הניהול לאדמין — הפעולות השכיחות ישר מכאן, בלי לעבור
							     למסך הניהול. המסלול = מה שנבחר בשליחה; שינוי מסלול, מקום בטור
							     וקציבה — במסך הניהול. -->
							{#if data.isAdmin}
								{#if a.status === 'pending'}
									<form method="POST" action="?/approve" use:enhance class="contents">
										<input type="hidden" name="id" value={a.id} />
										<input
											type="hidden"
											name="durationDays"
											value={a.requestedDurationDays ?? ''}
										/>
										<button type="submit" class={AD_BTN_OK} title="אישור ופרסום">✅ אשר</button>
									</form>
								{:else if a.status === 'approved' && !a.live && !a.paused}
									<!-- פג התוקף: אישור מחדש = תקופה חדשה מהיום, באותו מקום -->
									<form method="POST" action="?/approve" use:enhance class="contents">
										<input type="hidden" name="id" value={a.id} />
										<input
											type="hidden"
											name="durationDays"
											value={a.requestedDurationDays ?? ''}
										/>
										<button
											type="submit"
											class={AD_BTN_OK}
											title="תקופה חדשה מהיום, באותו מקום בטור">🔄 חדש</button
										>
									</form>
								{/if}
								{#if a.status === 'approved'}
									{#if a.paused}
										<form method="POST" action="?/resume" use:enhance class="contents">
											<input type="hidden" name="id" value={a.id} />
											<button type="submit" class={AD_BTN_OK} title="הימים השמורים נספרים מהיום"
												>▶ המשך</button
											>
										</form>
									{:else if a.live}
										<form method="POST" action="?/pause" use:enhance class="contents">
											<input type="hidden" name="id" value={a.id} />
											<button
												type="submit"
												class={AD_BTN_GHOST}
												title="יורדת מהאתר, הימים שנותרו נשמרים לה"
												onclick={(e) => {
													if (!confirm('להשהות את הפרסומת? היא תרד מהאתר והימים שנותרו יישמרו לה.'))
														e.preventDefault();
												}}>⏸ השהה</button
											>
										</form>
									{/if}
									<form method="POST" action="?/unapprove" use:enhance class="contents">
										<input type="hidden" name="id" value={a.id} />
										<button
											type="submit"
											class={AD_BTN_GHOST}
											title="חוזרת לממתינות בלי מחיקה"
											onclick={(e) => {
												if (!confirm('להוריד את הפרסומת מהאתר ולהחזיר אותה לממתינות?'))
													e.preventDefault();
											}}>⬇ הורד</button
										>
									</form>
								{/if}
								{#if a.status !== 'rejected'}
									<form method="POST" action="?/reject" use:enhance class="contents">
										<input type="hidden" name="id" value={a.id} />
										<input type="hidden" name="reason" value="" />
										<button
											type="submit"
											class={AD_BTN_DANGER}
											title="דחייה עם סיבה (לא חובה)"
											onclick={(e) => {
												const reason = prompt('סיבת הדחייה (אפשר להשאיר ריק):', '');
												if (reason === null) {
													e.preventDefault();
													return;
												}
												const input = e.currentTarget.form?.elements.namedItem('reason');
												if (input instanceof HTMLInputElement) input.value = reason;
											}}>❌ דחה</button
										>
									</form>
								{/if}
							{/if}
							<!-- דף הנחיתה — רק כשהפרסומת באמת מוצגת באתר -->
							{#if a.live}
								<a href="/ads/{a.id}" target="_blank" class={AD_BTN_GHOST} title="דף הנחיתה באתר">
									👁 {t.viewAd}
								</a>
							{/if}
							<!-- עריכה ממוקדת: פותח את הבילדר עם התוכן של המודעה הזו בדיוק,
							     והשליחה תעדכן רק אותה - מודעות אחרות שלך לא מושפעות -->
							<a
								href="/advertise/builder?edit={a.id}"
								class="rounded-full bg-amber-500 px-3 py-1.5 text-xs font-black text-black transition hover:bg-amber-400"
								title={t.editAdTitle}
							>
								{t.editAd}
							</a>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<!-- העסקים שלי -->
	<section
		id="businesses"
		use:collapsibleFloor
		class="w-full rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800"
	>
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-lg font-extrabold text-gray-900 dark:text-gray-100">
				{t.myBusinesses}
				{#if businesses.length}
					<span class="text-sm font-bold text-gray-400">({businesses.length})</span>
				{/if}
			</h2>
			<a
				href="/submit-business"
				class="text-sm font-bold text-blue-600 hover:underline dark:text-blue-400"
			>
				+ {t.addAnotherStore}
			</a>
		</div>

		{#if businesses.length === 0}
			<p class="py-6 text-center text-sm text-gray-500 dark:text-gray-400">{t.myBusinessesEmpty}</p>
		{:else}
			<ul class="space-y-3">
				{#each businesses as b (b.documentId)}
					<li
						class="flex items-start gap-3 rounded-xl border border-gray-100 p-3 dark:border-gray-700"
					>
						{#if b.logo}
							<img src={b.logo} alt="" class="h-14 w-14 flex-shrink-0 rounded-xl object-cover" />
						{:else}
							<div
								class="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-xl bg-gray-100 text-2xl dark:bg-gray-700"
							>
								🏪
							</div>
						{/if}

						<div class="min-w-0 flex-1">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="truncate font-bold text-gray-900 dark:text-gray-100">{b.name}</h3>
								<span
									class="rounded-full border px-2 py-0.5 text-[11px] font-bold {statusCls(
										b.status
									)}"
								>
									{statusLabel(b.status)}
								</span>
							</div>
							<p class="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
								{b.category || '—'}{b.city ? ' · ' + b.city : ''}{b.phone ? ' · ' + b.phone : ''} · {fmtDate(
									b.created_at
								)}
							</p>
							{#if b.discount}
								<p class="mt-1 truncate text-xs font-medium text-green-600 dark:text-green-400">
									🎁 {b.discount}
								</p>
							{/if}
							<p
								class="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-500 dark:text-gray-400"
							>
								<span>👁 {fmtNum.format(b.view_count)} {t.viewsLabel}</span>
								<span>☎️ {fmtNum.format(b.phone_reveal_count)} {t.statsRevealsShort}</span>
								{#if b.rating_count}
									<span>★ {b.rating.toFixed(1)} ({b.rating_count})</span>
								{/if}
							</p>
						</div>

						<!-- בעל הכרטיסייה עורך את הפרטים בעצמו — בכל סטטוס, גם כשהיא
						     עדיין ממתינה לאישור -->
						<div class="flex flex-shrink-0 flex-col gap-1.5 self-center">
							<a
								href="/business/{b.documentId}/edit"
								class="rounded-full bg-blue-600 px-3 py-1.5 text-center text-xs font-bold text-white transition hover:bg-blue-700"
							>
								✏️ {t.editMyCard}
							</a>
							{#if b.status === 'approved'}
								<a
									href="/business/{b.documentId}"
									class="rounded-full border border-gray-200 px-3 py-1.5 text-center text-xs font-bold text-gray-700 transition hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
								>
									{t.viewPage}
								</a>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>
