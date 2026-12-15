<script>
	import ProfileQuickMenu from '$lib/components/ProfileQuickMenu.svelte';
	import { headerHeight } from '$lib/actions/headerHeight';
	import './layout.css';
	import { lang, translations } from '$lib/i18n';
	import { get } from 'svelte/store';
	import MobileAdsDrawer from '$lib/components/MobileAdsDrawer.svelte';
	import MobileAdPopup from '$lib/components/MobileAdPopup.svelte';
	import { registerPaidAds } from '$lib/adPopupStore.js';
	import RightAdBanner from '$lib/components/RightAdBanner.svelte';
	import AdsSidebar from '$lib/components/AdsSidebar.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import WelcomeScreen from '$lib/components/WelcomeScreen.svelte';
	import Flag from '$lib/components/Flag.svelte';
	import SignupTip from '$lib/components/SignupTip.svelte';
	import ViewAsUser from '$lib/components/ViewAsUser.svelte';
	import { authUser, hydrateAuth } from '$lib/auth';
	import { adminNav } from '$lib/adminNav.js';
	import { page, navigating } from '$app/state';
	import { onMount } from 'svelte';
	import { parseAdImageFit } from '$lib/adImageFit';
	import { parseAdStyle, legacyAdStyle } from '$lib/adStyle';

	let { children, data } = $props();

	// מקור-האמת לזהות המשתמש הוא ה-session בשרת (data.user מ-+layout.server.js).
	$effect(() => hydrateAuth(data.user));

	// פרסומות משולמות → הפופ-אפ בנייד (הטור הימני הוא דסקטופ בלבד). לחיצה על
	// עסק בנייד מציגה אחת מהן לכמה שניות — אותו סבב כמו בקהילה בשכונה.
	$effect(() => {
		registerPaidAds(
			(data.approvedAds ?? [])
				.filter((a) => a.mainImage)
				.map((a) => ({
					id: a.id,
					title: a.title,
					description: a.subtitle,
					// כרטיס מוצר מהחנות - בלי כפתור המחיר (התמונה היא הקישור)
					cta: a.shop ? '' : a.cta || a.title,
					href: `/ads/${a.id}`,
					internal: true,
					// תמונה ייעודית לנייד גוברת על הראשית, עם ה-fit שלה
					image: a.mobileImage || a.mainImage,
					imageFit: parseAdImageFit(a.mobileImage ? a.mobileImageFit : a.mainImageFit),
					color: a.gradient,
					// הפופ-אפ מצויר מהעיצוב שהמפרסם קבע (כולל הזזת הטקסטים בנייד)
					card: a.shop
						? undefined
						: { logo: a.logo, style: parseAdStyle(a.adStyle) ?? legacyAdStyle(a.title) }
				}))
		);
	});

	// פריטים שממתינים לטיפול אדמין (עסקים + ביקורות + דיווחים + פרסומות +
	// בעלות). 0 לכל מי שאינו אדמין. מסמן את האווטאר בבועה אדומה עד שמישהו
	// מהאדמינים מטפל — אותו מספר בדיוק מוצג באזור האישי ועל אריחי הפאנל.
	//
	// page.data ולא data: ה-load של ה-layout הזה אינו רץ מחדש בניווט צד-לקוח,
	// ולכן בתוך פאנל הניהול הבועה נשענת על הספירה הטרייה שמחזיר
	// admin/+layout.server.js (אותו מפתח, דורס). בשאר האתר אין הבדל.
	const pending = $derived(
		/** @type {Record<string, number>} */ (page.data.pending ?? data.pending ?? {})
	);
	const pendingTotal = $derived(pending.total ?? 0);

	// אותה בועה, מהצד של בעל העסק: כרטיסיות שהמערכת זיהתה כשלו והוא עוד
	// לא דרש אותן. הקישור מוביל אל המדור שבאזור האישי שבו דורשים אותן.
	const myMatches = $derived(data.myMatches ?? 0);
	const alertTotal = $derived(pendingTotal + myMatches);
	const alertTitle = $derived(
		pendingTotal > 0
			? `${pendingTotal} פריטים ממתינים לטיפול`
			: `${myMatches} כרטיסיות מחכות לך באתר`
	);

	// פירוט ההתראה — מה בדיוק מחכה ואיפה מטפלים בזה. המספר לבדו לא אמר
	// כלום ("1 — אבל של מה?"), ולכן לחיצה על האווטאר פותחת רשימה: שורה לכל
	// סוג שיש בו משהו (עסקים לאישור, ביקורות, דיווחים, פרסומות, בעלות —
	// מאותה רשימה של פאנל הניהול) ועוד "כרטיסיות שמחכות לך" לבעל עסק.
	const alertItems = $derived.by(() => {
		const items = adminNav(Boolean(data.isAdmin), Boolean(data.superAdmin))
			.filter((i) => i.notify && i.alert && (pending[i.alert] ?? 0) > 0)
			.map((i) => ({
				href: i.href,
				icon: i.icon,
				label: i.title,
				desc: i.desc,
				n: pending[/** @type {string} */ (i.alert)]
			}));
		if (myMatches > 0) {
			items.push({
				href: '/profile#claims',
				icon: '🪪',
				label: 'כרטיסיות שמחכות לך',
				desc: 'המערכת זיהתה כרטיסיות שנראות שלך — אפשר לדרוש אותן',
				n: myMatches
			});
		}
		return items;
	});
	// לחיצה על האווטאר = האזור האישי המלא; התפריט נפתח רק בריחוף, כקיצור דרך.
	// השהיית סגירה קצרה — כדי שמעבר העכבר מהכפתור אל התפריט לא יסגור אותו.
	let alertsOpen = $state(false);
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let alertsCloseTimer;
	const openAlerts = () => {
		clearTimeout(alertsCloseTimer);
		alertsOpen = true;
	};
	const closeAlertsSoon = () => {
		clearTimeout(alertsCloseTimer);
		alertsCloseTimer = setTimeout(() => (alertsOpen = false), 150);
	};

	// הטענת Google Analytics (gtag) בצד-הלקוח — רק אם הוגדר מזהה מדידה.
	// עלות שרת אפסית: הסקריפט נטען מגוגל, לא מאיתנו.
	onMount(() => {
		const gaId = data.gaId;
		if (!gaId || typeof document === 'undefined') return;
		if (document.getElementById('ga-gtag')) return;
		const s = document.createElement('script');
		s.id = 'ga-gtag';
		s.async = true;
		s.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
		document.head.appendChild(s);
		const w = /** @type {any} */ (window);
		w.dataLayer = w.dataLayer || [];
		w.gtag = function () {
			// eslint-disable-next-line prefer-rest-params
			w.dataLayer.push(arguments);
		};
		w.gtag('js', new Date());
		w.gtag('config', gaId);
	});

	// Support for Svelte 5 state-like behavior from store
	let currentLang = $state('he');
	lang.subscribe((v) => {
		currentLang = v;
		if (typeof document !== 'undefined') {
			document.documentElement.lang = v;
			document.documentElement.dir = /** @type {any} */ (translations)[v]?.dir || 'rtl';
		}
	});

	const t = $derived(/** @type {any} */ (translations)[currentLang] || translations.he);

	let isLangMenuOpen = $state(false);

	/** @param {string} l */
	const changeLang = (l) => {
		lang.set(l);
		isLangMenuOpen = false;
	};

	/** @type {any} */
	let user = $state(null);
	authUser.subscribe((v) => (user = v));
	// תמונת הפרופיל לא נטענה (קישור שפג / חסום) → חוזרים לאות הראשונה
	let avatarBroken = $state(false);

	// "צפה כ…" בתפריט הפרופיל (ProfileQuickMenu): גולש מחובר או אורח, לקריאה בלבד (/api/view-as).
	// בזמן צפייה (עוגיית view_as_on) הדרך חזרה היא הפס הצף ViewAsUser, ולכן אין כאן שורות.
	let viewingAs = $state(false);
	$effect(() => {
		viewingAs = /(?:^|;\s*)view_as_on=/.test(document.cookie);
	});
	/** @param {'member' | 'guest'} mode */
	async function enterView(mode) {
		try {
			const res = await fetch('/api/view-as', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ mode })
			});
			const out = await res.json().catch(() => ({}));
			if (res.ok && out?.success) {
				// גולש מחובר — אותו דף מחדש; אורח — לדף הבית (דף אישי היה שולח להתחברות)
				if (mode === 'member') location.reload();
				else location.href = '/';
				return;
			}
			alert(out?.message || 'לא הצלחנו להחליף תצוגה — נסו שוב');
		} catch {
			alert('בעיית תקשורת — התצוגה לא הוחלפה. נסו שוב');
		}
	}
	const quickViews = $derived(
		data.isAdmin && !viewingAs
			? [
					{ icon: '👤', label: 'צפה כגולש מחובר', pick: () => enterView('member') },
					{ icon: '👻', label: 'הכנס כאורח', pick: () => enterView('guest') }
				]
			: []
	);

	// קודי הדגלים ב-flagcdn (ISO 3166-1 alpha-2) — אותו מקור דגלים כמו בשאר
	// אתרי הרשת, במקום אימוג'י שלא נתמך ב-Windows.
	/** @type {Record<string, string>} */
	const flagCodes = {
		he: 'il',
		en: 'gb',
		ru: 'ru'
	};
</script>

<!-- אווטאר המשתמש בהדר: תמונת הפרופיל אם יש, אחרת האות הראשונה של השם -->
{#snippet userAvatar()}
	{#if user?.avatar && !avatarBroken}
		<img
			src={user.avatar}
			alt=""
			width="24"
			height="24"
			decoding="async"
			referrerpolicy="no-referrer"
			onerror={() => (avatarBroken = true)}
			class="h-6 w-6 flex-shrink-0 rounded-full object-cover"
		/>
	{:else}
		<span
			class="login-grad flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold"
			aria-hidden="true">{(user?.name || user?.email || '?').charAt(0).toUpperCase()}</span
		>
	{/if}
{/snippet}

<svelte:document
	onkeydown={(e) => {
		if (e.key === 'Escape') alertsOpen = false;
	}}
/>

<svelte:head>
	<link rel="icon" type="image/png" href="/favicon.png?v=4" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=4" />
	<!-- כותרת גיבוי בלבד: כל דף ציבורי דורס אותה דרך <Seo> ($lib/components/Seo.svelte) -->
	<title>{t.title} - יוצאים לחירות</title>
	<!-- תגי ה-Open Graph / Twitter מוגדרים פר-דף ברכיב <Seo>. תג גלובלי כאן היה
	     מקדים את הפר-דפי ב-HTML, וכל שיתוף של דף עסק בוואטסאפ היה מציג את שם
	     האתר במקום את שם העסק. גם מידות התמונה יצאו מכאן: לדף עסק יש לוגו משלו,
	     ומידות קשיחות היו משקרות לגביו. -->
</svelte:head>

<a
	href="#main-content"
	class="sr-only absolute top-4 left-4 z-[100] rounded-lg bg-blue-600 px-4 py-2 text-white transition-all focus:not-sr-only focus:ring-2 focus:ring-blue-500 focus:outline-none"
>
	דלג לתוכן המרכזי
</a>

<!-- פס התקדמות בזמן ניווט: SvelteKit נשאר על הדף הקודם עד שהחדש מוכן, ובלי סימן כלשהו הלחיצה מרגישה כאילו לא קרה כלום. הפס נדלק מיידית עם הלחיצה — משוב תוך כדי הטעינה, גם במחיר הבהוב קצר בניווט מהיר. -->
{#if navigating.to}
	<div class="nav-progress" role="status" aria-label="טוען…"></div>
{/if}

<!-- מסך פתיחה אחרי הרשמה / התחברות — גלובלי, מופעל ע"י ?welcome ב-URL -->
<WelcomeScreen userName={user?.name || ''} />

<MobileAdsDrawer />
<!-- "צפה כ…" למנהלים: צפייה כגולש מחובר או כאורח, לקריאה בלבד (פס צף בפינה) -->
<ViewAsUser admin={Boolean(data.isAdmin)} />
<ProfileQuickMenu
	items={data.user ? [{ href: '/profile#me', icon: '👤', label: 'הפרטים שלי' }, { href: '/profile#businesses', icon: '🏪', label: 'העסקים שלי' }, { href: '/profile#ads', icon: '📢', label: 'הפרסומות שלי' }, { href: '/manage', icon: '💼', label: 'ניהול העסק' }, { href: '/submit-business', icon: '➕', label: 'הוספת עסק' }, ...(data.isAdmin ? [{ href: '/admin', icon: '🛡️', label: 'ניהול' }, { href: '/admin/stats', icon: '📊', label: 'סטטיסטיקות' }] : [])] : []}
	views={quickViews}
/>
<MobileAdPopup />

<div class="relative min-h-screen bg-gray-950 text-gray-100" dir={t.dir}>
	<!-- Header -->
	<header
		use:headerHeight
		class="sticky top-0 z-50 border-b border-gray-800 bg-gray-900/80 backdrop-blur-md"
	>
		<div class="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
			<div class="flex items-center justify-between">
				<!-- Title & Logo Section -->
				<a
					href="/"
					class="group -ms-2 flex min-w-0 flex-1 items-center gap-1 sm:ms-0 sm:gap-3"
					title={t.homeTooltip}
					aria-label={t.homeTooltip}
				>
					<!-- הלוגו גדל בריחוף מעל הקישור כולו (group-hover), כדי שגם מי
					     שהעכבר שלו מתקרב מכיוון הכותרת יקבל את הרמז שזה קישור לדף הבית. -->
					<!-- width/height = המידות האמיתיות של הקובץ (400×333): הדפדפן שומר את
					     היחס עוד לפני שהתמונה נטענת, וההדר לא קופץ. ה-CSS (h-14 w-auto)
					     קובע את הגודל המוצג בפועל. fetchpriority=high — זו התמונה הראשונה
					     בכל דף, ולכן היא לא lazy. -->
					<img
						src="/images/logo-professionals.webp"
						alt="לוגו בעלי מקצוע כשירים — סדר בכל עניין"
						width="400"
						height="333"
						fetchpriority="high"
						decoding="async"
						class="h-14 w-auto rounded-lg object-contain shadow-sm transition-transform duration-300 ease-out group-hover:scale-125 sm:h-18"
					/>
					<div class="flex flex-col text-right transition-opacity group-hover:opacity-80">
						<!-- שם המותג בכותרת הוא <p> ולא <h1>: ה-h1 שייך לכותרת הייחודית של כל דף
						     (שם העסק בדף עסק, כותרת האינדקס בדף הבית). h1 גלובלי זהה בכל הדפים
						     היה מטשטש לגוגל במה כל דף עוסק. -->
						<!-- הגרדיאנט בגוונים בהירים (400/300) ולא 600: הכותרת יושבת על רקע
						     gray-900 כהה, וכחול-סגול כהה כמעט נבלע בו. -->
						<p
							class="bg-gradient-to-r from-sky-400 via-blue-300 to-fuchsia-400 bg-clip-text text-right text-sm leading-tight font-black text-transparent sm:text-4xl"
						>
							מדריך בעלי מקצוע כשירים
						</p>
						<p class="hidden text-right text-lg font-bold text-blue-50/90 sm:block dark:text-white">
							{t.subtitle}
						</p>
					</div>
				</a>

				<!-- Action Buttons — סדר ה-DOM הוא מימין לשמאל (העמוד ב-RTL):
				     שפה, מידע, הוסף עסק, ואזור אישי בקצה השמאלי.
				     בנייד הם דחוסים (gap-1, ריפוד צר) כדי לפנות רוחב ללוגו
				     ולשם המותג שמימין. -->
				<div class="flex flex-shrink-0 items-center gap-1 sm:gap-3">
					<!-- Language Selector -->
					<div class="relative flex items-center">
						<button
							onclick={() => (isLangMenuOpen = !isLangMenuOpen)}
							class="dark:hover:bg-gray-750 flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-1 text-lg shadow-sm transition-all hover:bg-gray-50 hover:shadow-md sm:gap-2 sm:px-4 sm:py-2 sm:text-xl dark:border-gray-700 dark:bg-gray-800"
							title="Change Language"
						>
							<Flag
								code={flagCodes[currentLang]}
								label={currentLang === 'he'
									? t.israel
									: currentLang === 'en'
										? t.english
										: t.russia}
							/>
							<span class="hidden text-sm font-bold text-gray-700 sm:inline dark:text-gray-200">
								{currentLang === 'he' ? t.israel : currentLang === 'en' ? t.english : t.russia}
							</span>
							<svg
								class="h-4 w-4 text-gray-400 transition-transform {isLangMenuOpen
									? 'rotate-180'
									: ''}"
								fill="none"
								stroke="currentColor"
								viewBox="0 0 24 24"
								aria-hidden="true"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M19 9l-7 7-7-7"
								/>
							</svg>
						</button>

						{#if isLangMenuOpen}
							<div
								class="absolute top-full z-[100] mt-2 flex w-36 flex-col overflow-hidden rounded-xl border border-gray-100 bg-white py-1 shadow-2xl dark:border-gray-700 dark:bg-gray-800 {t.dir ===
								'rtl'
									? 'right-0'
									: 'left-0'}"
							>
								<button
									onclick={() => changeLang('he')}
									class="flex items-center gap-3 px-3 py-2.5 text-right text-sm transition-colors hover:bg-gray-50 dark:hover:bg-gray-700"
								>
									<Flag code="il" label={t.israel} />
									<span class="font-medium text-gray-700 dark:text-gray-200">{t.israel}</span>
								</button>
								<button
									onclick={() => changeLang('en')}
									class="flex items-center gap-3 px-3 py-2.5 text-right text-sm transition-colors hover:bg-gray-50 dark:hover:bg-gray-700"
								>
									<Flag code="gb" label={t.english} />
									<span class="font-medium text-gray-700 dark:text-gray-200">{t.english}</span>
								</button>
								<button
									onclick={() => changeLang('ru')}
									class="flex items-center gap-3 px-3 py-2.5 text-right text-sm transition-colors hover:bg-gray-50 dark:hover:bg-gray-700"
								>
									<Flag code="ru" label={t.russia} />
									<span class="font-medium text-gray-700 dark:text-gray-200">{t.russia}</span>
								</button>
							</div>
						{/if}
					</div>

					<!-- כפתור "מידע" — האודות ותנאי הקהילה, בדף מלא (/policy) ולא
					     בחלון צף: החלון הצף כיסה את הדף, נעל את הגלילה שמאחוריו
					     ולא נשמר בהיסטוריה — כפתור "אחורה" יצא ממנו מהאתר כולו. -->
					<a
						href="/policy"
						class="flex items-center gap-2 rounded-full bg-gradient-to-r from-yellow-200 to-yellow-400 px-2 py-1.5 text-sm font-bold text-yellow-900 shadow-sm transition-all hover:scale-105 hover:shadow-md active:scale-95 sm:px-4 sm:py-2.5"
						title={t.communityPolicyTitle}
					>
						<!-- אייקון "מידע" (i בעיגול) ולא אייקון מסמך: הכפתור נקרא "מידע",
						     והצמד אייקון+כיתוב צריך לספר את אותו סיפור. -->
						<svg
							class="h-5 w-5"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
							aria-hidden="true"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						<!-- "מידע" מילה קצרה, ולכן הכיתוב נגלה כבר ב-sm ולא רק ב-lg כמו
						     הכיתוב הארוך שהיה כאן קודם. -->
						<span class="hidden sm:inline">{t.info}</span>
					</a>

					<!-- Add Store Button -->
					<a
						href="/submit-business"
						class="group flex items-center gap-1 overflow-hidden rounded-full bg-gradient-to-r from-blue-600 to-purple-600 px-2 py-1.5 text-sm font-bold text-white shadow-md transition-all hover:scale-105 hover:shadow-lg active:scale-95 sm:gap-2 sm:px-5 sm:py-2.5"
						title={t.addStore}
					>
						<svg
							class="h-5 w-5 transition-transform group-hover:rotate-90"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2.5"
								d="M12 4v16m8-8H4"
							/>
						</svg>
						<span class="hidden sm:inline">{t.addStore}</span>
					</a>

					<!-- User Auth Section — תצוגת האזור האישי מפורטת מהגמ"ח הארצי:
					     גלולה כהה ובתוכה עיגול אווטאר בגרדיאנט ענבר–ורוד ושם המשתמש.
					     הגרדיאנט הזה, ולא הכחול-סגול של "הוסף עסק", כדי ששני הכפתורים
					     הסמוכים לא ייראו כאותו כפתור. ההתנתקות ופרטי המשתמש בעמוד /profile.
					     כשיש פריטים שממתינים לטיפול (אדמין) — בועה אדומה ממוספרת בפינה,
					     והקישור מוביל ישר לפאנל שבאזור האישי. -->
					{#if user && alertTotal > 0}
						<!-- יש התראות: לחיצה → האזור האישי; ריחוף → תפריט קיצורי דרך. -->
						<div
							class="relative flex items-center"
							role="group"
							onmouseenter={openAlerts}
							onmouseleave={closeAlertsSoon}
							onfocusin={openAlerts}
							onfocusout={closeAlertsSoon}
						>
							<a
								href="/profile"
								onclick={() => (alertsOpen = false)}
								class="relative flex flex-shrink-0 items-center gap-2 rounded-full bg-[#1c2f5a] px-1.5 py-1.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#2a4379] sm:px-3 sm:py-2"
								title={alertTitle}
								aria-label={`${t.myArea} – ${user.name} – ${alertTitle}`}
							>
								{@render userAvatar()}
								<span class="hidden max-w-[120px] truncate sm:inline"
									>{user.name || user.email}</span
								>
								<span
									class="pointer-events-none absolute -top-1.5 -left-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] leading-none font-black text-white shadow-lg ring-2 ring-gray-900"
								>
									<span class="sr-only">פריטים ממתינים לטיפול:</span>{alertTotal > 99
										? '99+'
										: alertTotal}
								</span>
							</a>

							{#if alertsOpen}
								<div class="absolute top-full left-0 z-[100] w-72 pt-2">
									<div
										class="overflow-hidden rounded-xl border border-gray-100 bg-white text-right shadow-2xl dark:border-gray-700 dark:bg-gray-800"
										role="menu"
										dir="rtl"
									>
										<p
											class="border-b border-gray-100 px-3 py-2 text-xs font-bold text-gray-500 dark:border-gray-700 dark:text-gray-400"
										>
											{alertTitle}
										</p>
										{#each alertItems as item (item.href)}
											<a
												href={item.href}
												role="menuitem"
												onclick={() => (alertsOpen = false)}
												class="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-gray-50 dark:hover:bg-gray-700"
											>
												<span class="text-lg" aria-hidden="true">{item.icon}</span>
												<span class="min-w-0 flex-1">
													<span class="block text-sm font-bold text-gray-800 dark:text-gray-100"
														>{item.label}</span
													>
													<span class="block truncate text-[11px] text-gray-500 dark:text-gray-400"
														>{item.desc}</span
													>
												</span>
												<span
													class="flex h-6 min-w-6 flex-shrink-0 items-center justify-center rounded-full bg-rose-500 px-1.5 text-xs font-black text-white"
													>{item.n}</span
												>
											</a>
										{/each}
										<a
											href="/profile"
											role="menuitem"
											onclick={() => (alertsOpen = false)}
											class="block border-t border-gray-100 px-3 py-2 text-center text-xs font-bold text-blue-600 hover:bg-gray-50 dark:border-gray-700 dark:text-blue-300 dark:hover:bg-gray-700"
										>
											{t.myArea} ←
										</a>
									</div>
								</div>
							{/if}
						</div>
					{:else if user}
						<a
							href="/profile"
							class="relative flex flex-shrink-0 items-center gap-2 rounded-full bg-[#1c2f5a] px-1.5 py-1.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#2a4379] sm:px-3 sm:py-2"
							title={t.myArea}
							aria-label={`${t.myArea} – ${user.name}`}
						>
							{@render userAvatar()}
							<span class="hidden max-w-[120px] truncate sm:inline">{user.name || user.email}</span>
						</a>
					{:else}
						<!-- אורח: יד ובועה "לא רשום עדיין?" תלויות מתחת לכפתור (בעברית בלבד) -->
						<span class="relative inline-flex flex-shrink-0">
							<a
								href="/auth/login"
								class="login-grad flex flex-shrink-0 items-center gap-1.5 rounded-full px-2 py-1.5 text-sm font-bold text-white shadow-sm transition-all hover:brightness-110 sm:px-4 sm:py-2"
								title={t.login}
							>
								<span aria-hidden="true">👤</span>
								<span class="hidden sm:inline">{t.login}</span>
							</a>
							<SignupTip href="/auth/login" from="#ca8a04" to="#ea580c" hidden={currentLang !== 'he'} />
						</span>
					{/if}
				</div>
			</div>
		</div>
	</header>

	<!-- שורת המשנה בנייד — מחוץ להדר הדביק: היא נגללת עם הדף ולא מקבעת
	     שורה שלמה מכל מסך. ההדר הדביק נשאר שורה אחת. בדסקטופ היא ממשיכה
	     לשבת בתוך ההדר, לצד הלוגו. -->
	<p
		class="border-b border-gray-800 bg-gray-900 px-4 py-1.5 text-center text-[11px] font-semibold text-blue-300 sm:hidden"
	>
		{t.subtitle}
	</p>

	<div class="layout-container">
		<!-- ב-RTL הילד הראשון הוא הצד הימני: הפרסומות בימין, אתרי הרשת בשמאל.
		     approvedAds מגיע ל-RightAdBanner בלבד - אין פרסומות בטור השמאלי. -->
		<RightAdBanner approvedAds={data.approvedAds ?? []} />
		<main id="main-content" tabindex="-1" class="main-content">
			{@render children()}
		</main>
		<AdsSidebar />
	</div>

	<Footer />
</div>

<style>
	/* גופן האתר מוגדר ב-layout.css (Heebo ואחריו רשת הביטחון), כדי שהוא
	   יחול גם על תוכן שאינו יורש מ-body של הרכיב הזה. */

	/* פס ההתקדמות של הניווט */
	.nav-progress {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: 3px;
		z-index: 100;
		transform-origin: left center;
		background: linear-gradient(90deg, #4f46e5, #7c3aed, #f5d57a);
		animation: nav-progress 8s cubic-bezier(0.15, 0.85, 0.25, 1) forwards;
	}
	:global(html[dir='rtl']) .nav-progress {
		transform-origin: right center;
	}
	@keyframes nav-progress {
		0% {
			transform: scaleX(0.04);
			opacity: 1;
		}
		25% {
			transform: scaleX(0.55);
		}
		60% {
			transform: scaleX(0.82);
		}
		100% {
			transform: scaleX(0.97);
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.nav-progress {
			animation-duration: 0s;
			transform: scaleX(1);
			opacity: 1;
		}
	}

	/* פריסת התוכן עם שני מסילות פרסום (מפורט מקהילה) */
	.layout-container {
		max-width: 1440px;
		margin: 0 auto;
		display: flex;
		gap: 2rem;
		padding: 2rem 2rem 0 2rem;
		width: 100%;
	}

	.main-content {
		flex: 1;
		min-width: 0;
	}

	@media (max-width: 1024px) {
		.layout-container {
			padding: 0;
			gap: 0;
			flex-direction: column;
			max-width: 100vw;
			/* clip ולא hidden: hidden הופך את האלמנט ל-scroll container ושובר position:sticky של צאצאים */
			overflow-x: clip;
		}
		.main-content {
			max-width: 100vw;
			overflow-x: clip;
		}
	}
</style>
