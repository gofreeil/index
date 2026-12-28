<script>
	// עסק חדש בלשונית "לפרסום": תמונה + הזמנה מוכנה. העתקה או שיתוף מסמנים
	// וי (נשמר בשרת, לכל האדמינים), ומרגע זה אפשר להסיר את העסק מהרשימה.
	import { onMount } from 'svelte';
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { buildNewBusinessWhatsapp } from '$lib/adminWhatsapp.js';
	import { toBusiness } from '$lib/businessShape.js';
	import { imgUrl, imgFallback } from '$lib/img.js';

	/** @type {{ business: any, mark: { at: string, by: string } | null }} */
	let { business, mark } = $props();

	const biz = $derived(toBusiness(business));
	const image = $derived(biz.banner || biz.logo);
	const generated = $derived(buildNewBusinessWhatsapp(business));
	/** @type {string | null} */
	let edited = $state(null);
	const text = $derived(edited ?? generated);

	/** @type {File | null} */
	let file = $state.raw(null);
	let canShare = $state(false);
	let busy = $state(false);
	let note = $state('');
	let failed = $state(false);

	/** @param {string} msg @param {boolean} [isError] */
	function say(msg, isError = false) {
		note = msg;
		failed = isError;
	}

	// הקובץ נטען מראש: שיתוף והעתקה מותרים רק מיד אחרי הלחיצה
	onMount(async () => {
		const touch = matchMedia('(pointer: coarse)').matches;
		if (!image) {
			canShare = touch && !!navigator.share;
			return;
		}
		for (const url of new Set([imgUrl(image, 1200), image])) {
			try {
				const res = await fetch(url, { headers: { Accept: 'image/jpeg,image/png' } });
				if (!res.ok) continue;
				const blob = await res.blob();
				const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
				file = new File([blob], `business.${ext}`, { type: blob.type });
				break;
			} catch {
				/* מנסים את הכתובת הבאה */
			}
		}
		if (!file) {
			say('התמונה לא נטענה, ולכן אפשר לשלוח כרגע רק את הטקסט. רעננו את הדף ונסו שוב.', true);
		}
		canShare = touch && !!navigator.share && (!file || !!navigator.canShare?.({ files: [file] }));
	});

	/** @param {'copied' | 'remove'} op */
	async function save(op) {
		busy = true;
		try {
			const body = new FormData();
			body.set('documentId', biz.documentId);
			body.set('op', op);
			const res = await fetch('?/promo', {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = /** @type {any} */ (deserialize(await res.text()));
			if (result.type !== 'success') {
				say(result.data?.error || 'הסימון לא נשמר. נסו שוב בעוד רגע.', true);
				return;
			}
			await invalidateAll();
		} catch {
			say('אין חיבור לשרת, הסימון לא נשמר. נסו שוב.', true);
		} finally {
			busy = false;
		}
	}

	async function share() {
		// חלק מגרסאות ווצאפ משמיטות את הטקסט כשמצורפת תמונה — שיהיה מוכן להדבקה
		navigator.clipboard?.writeText(text).catch(() => {});
		try {
			await navigator.share(file ? { files: [file], text } : { text });
		} catch (e) {
			if (/** @type {any} */ (e)?.name !== 'AbortError') {
				say('השיתוף לא נפתח. אפשר להעתיק את ההזמנה והתמונה בכפתורים.', true);
			}
			return;
		}
		say('ההזמנה גם הועתקה. אם היא חסרה ליד התמונה, הדביקו אותה.');
		await save('copied');
	}

	async function copyText() {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			say('הדפדפן חסם את ההעתקה. סמנו את הטקסט והעתיקו ידנית.', true);
			return;
		}
		say('ההזמנה הועתקה. עכשיו מדביקים אותה בקבוצה.');
		await save('copied');
	}

	/** @param {File} f @returns {Promise<Blob>} הלוח של הדפדפן מקבל PNG בלבד */
	async function toPng(f) {
		const bmp = await createImageBitmap(f);
		const canvas = document.createElement('canvas');
		canvas.width = bmp.width;
		canvas.height = bmp.height;
		canvas.getContext('2d')?.drawImage(bmp, 0, 0);
		return new Promise((ok, no) =>
			canvas.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png')
		);
	}

	async function copyImage() {
		if (!file) return;
		try {
			await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(file) })]);
			say('התמונה הועתקה. עכשיו מדביקים אותה בקבוצה.');
		} catch {
			say('הדפדפן חסם את העתקת התמונה. לחצו עליה לחיצה ארוכה או ימנית ושמרו אותה.', true);
		}
	}

	const BTN =
		'rounded-lg border border-gray-600 px-3 py-2 text-sm font-bold text-gray-200 transition hover:bg-gray-800 disabled:opacity-40';
</script>

<article
	class="rounded-2xl border bg-gray-900/50 p-3 {mark ? 'border-green-500/40' : 'border-gray-800'}"
>
	<div class="flex items-center gap-2">
		<h3 class="min-w-0 flex-1 truncate font-bold text-gray-100">
			<a href="/business/{biz.documentId}" class="hover:underline">{biz.name}</a>
		</h3>
		{#if mark}
			<span class="flex-shrink-0 text-sm font-bold text-green-400">
				✓ הועתק{mark.by ? ` · ${mark.by}` : ''}
			</span>
		{/if}
	</div>

	<div class="mt-2 flex flex-col gap-3 sm:flex-row">
		{#if image}
			<img
				src={imgUrl(image, 640)}
				use:imgFallback={image}
				alt={biz.name}
				class="h-40 w-full flex-shrink-0 rounded-xl bg-gray-950 object-contain sm:w-40"
			/>
		{:else}
			<p
				class="flex-shrink-0 rounded-xl border border-dashed border-amber-500/40 p-3 text-sm text-amber-200 sm:w-40"
			>
				לעסק הזה אין תמונה, ולכן יישלח רק הטקסט.
				<a href="/admin/business/{biz.documentId}" class="block underline">להוספת תמונה ←</a>
			</p>
		{/if}
		<textarea
			rows="6"
			aria-label="ההזמנה לפרסום של {biz.name}"
			value={text}
			oninput={(e) => (edited = e.currentTarget.value)}
			class="min-h-40 w-full min-w-0 rounded-lg border border-gray-700 bg-gray-950 p-2.5 text-sm leading-relaxed text-gray-100 focus:border-emerald-500/60 focus:outline-none"
		></textarea>
	</div>

	<div class="mt-2 flex flex-wrap items-center gap-2">
		{#if canShare}
			<button
				type="button"
				onclick={share}
				disabled={busy}
				class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:opacity-40"
			>
				📣 {file ? 'פרסם תמונה והזמנה' : 'פרסם הזמנה'}
			</button>
		{/if}
		<button type="button" onclick={copyText} disabled={busy} class={BTN}>📋 העתק הזמנה</button>
		{#if image}
			<button type="button" onclick={copyImage} disabled={!file} class={BTN}>🖼️ העתק תמונה</button>
		{/if}
		{#if mark}
			<button
				type="button"
				onclick={() => save('remove')}
				disabled={busy}
				title="העסק יורד מרשימת הפרסום בלבד ונשאר באתר"
				class="ms-auto rounded-lg border border-red-500/40 px-3 py-2 text-sm font-bold text-red-300 transition hover:bg-red-900/40 disabled:opacity-40"
			>
				🗑 מחק מהרשימה
			</button>
		{/if}
	</div>
	{#if note}
		<p role="status" class="mt-2 text-sm {failed ? 'text-red-300' : 'text-green-300'}">{note}</p>
	{/if}
</article>
