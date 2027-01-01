<script>
	// ─────────────────────────────────────────────────────────────
	// /manage — ניהול העסק: לקוחות, ספקים, משימות, כספים, מלאי, הצעות מחיר.
	// הלשוניות והשדות מוגדרים ב-$lib/manage/schema.js; כאן מסך אחד לכולן.
	// ─────────────────────────────────────────────────────────────
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { untrack } from 'svelte';
	import { parseSmart, addDays } from '$lib/manage/smart.js';
	import {
		MODULES,
		COLLECTIONS,
		CLIENT_STAGES,
		MAX_LINES,
		moduleById,
		cleanRecord,
		quoteTotal,
		todayIL,
		toNumber
	} from '$lib/manage/schema.js';
	import { toCsv, parseCsv, download } from '$lib/manage/csv.js';
	import { parsePhoneIL } from '$lib/phoneIL.js';
	import { downloadIcs } from '$lib/calendar.js';

	/** @type {{ data: any }} */
	let { data } = $props();

	const emptyCrm = () => Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
	/** @type {Record<string, any[]>} */
	let crm = $state(untrack(() => data.crm ?? emptyCrm()));

	const TABS = [
		{ id: 'today', icon: '📊', label: 'היום', hint: 'מה דחוף עכשיו ואיך העסק מתקדם' },
		...MODULES
	];
	const startTab = page.url.searchParams.get('tab');
	let tab = $state(TABS.some((t) => t.id === startTab) ? String(startTab) : 'today');
	let q = $state('');
	let filter = $state('');

	/** @type {any} הרשומה שבעריכה */
	let draft = $state(null);
	let draftTab = $state('');
	let formError = $state('');

	/** @type {{kind: 'ok'|'error', text: string} | null} */
	let notice = $state(null);
	let saving = $state(false);
	/** @type {any[]} שינויים שעוד לא נשמרו בשרת */
	let unsaved = $state([]);

	const today = todayIL();
	const month = today.slice(0, 7);
	const mod = $derived(moduleById(tab));
	const draftMod = $derived(moduleById(draftTab));

	/** @param {string} id */
	function go(id) {
		tab = id;
		q = '';
		filter = '';
		draft = null;
		try {
			replaceState(`/manage?tab=${id}`, {});
		} catch {
			/* לפני שהראוטר מוכן */
		}
	}

	const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

	// ── שמירה: תור אחד, כדי ששתי שמירות לא ידרסו זו את זו ──
	async function flush() {
		if (saving) return;
		saving = true;
		try {
			while (unsaved.length) {
				const res = await fetch('/api/crm', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify($state.snapshot(unsaved[0]))
				});
				if (res.status === 401) throw new Error('login');
				if (!res.ok) throw new Error('server');
				const out = await res.json();
				unsaved.shift();
				if (out.full?.length) {
					notice = {
						kind: 'error',
						text: 'הגעתם לתקרת הרשומות בלשונית. מחקו ישנות כדי להוסיף חדשות.'
					};
				}
				if (!unsaved.length) crm = out.data;
			}
			if (notice?.kind !== 'error' || !unsaved.length) notice ??= { kind: 'ok', text: 'נשמר' };
		} catch (e) {
			notice = {
				kind: 'error',
				text:
					e instanceof Error && e.message === 'login'
						? 'החיבור לחשבון פג. התחברו מחדש בלשונית אחרת ואז לחצו "נסו שוב".'
						: 'השינוי עוד לא נשמר (תקלת רשת או שרת). הוא נשאר על המסך — לחצו "נסו שוב".'
			};
		} finally {
			saving = false;
		}
	}

	/** @param {{upsert?: Record<string, any[]>, remove?: Record<string, string[]>}} change */
	function commit(change) {
		for (const [c, list] of Object.entries(change.upsert ?? {})) {
			for (const rec of list) {
				const i = crm[c].findIndex((r) => r.id === rec.id);
				if (i >= 0) crm[c][i] = rec;
				else crm[c].unshift(rec);
			}
		}
		for (const [c, ids] of Object.entries(change.remove ?? {})) {
			crm[c] = crm[c].filter((r) => !ids.includes(r.id));
		}
		notice = null;
		unsaved.push(change);
		flush();
	}

	/** @param {string} collection @param {any} rec */
	const save = (collection, rec) =>
		commit({ upsert: { [collection]: [{ ...rec, updatedAt: Date.now() }] } });

	/** @param {string} collection @param {any} [rec] @param {any} [preset] */
	function edit(collection, rec, preset = {}) {
		draftTab = collection;
		formError = '';
		const m = moduleById(collection);
		if (rec) draft = structuredClone($state.snapshot(rec));
		else {
			draft = { id: newId(), createdAt: Date.now(), ...preset };
			for (const f of m?.fields ?? []) {
				if (draft[f.key] !== undefined) continue;
				draft[f.key] = f.type === 'select' ? f.options?.[0] : f.key === 'date' ? today : '';
			}
			if (collection === 'quotes') {
				draft.lines ??= [{ desc: '', qty: 1, price: '' }];
				if (draft.validDays === '') draft.validDays = 14;
			}
		}
	}

	/** @param {SubmitEvent} e */
	function submit(e) {
		e.preventDefault();
		const rec = cleanRecord(draftTab, $state.snapshot(draft));
		if (!rec) {
			const missing = draftMod?.fields.find(
				(f) => f.required && String(draft[f.key] ?? '').trim() === ''
			);
			formError = `חסר: ${missing?.label ?? 'שדה חובה'}`;
			document.getElementById(`f-${missing?.key}`)?.focus();
			return;
		}
		save(draftTab, rec);
		draft = null;
	}

	/** @param {string} collection @param {any} rec */
	function remove(collection, rec) {
		if (!confirm(`למחוק את "${rec[moduleById(collection)?.title ?? 'name']}"? אי אפשר לשחזר.`))
			return;
		commit({ remove: { [collection]: [rec.id] } });
		draft = null;
	}

	// ── תצוגה ──
	const nf = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
	/** @param {unknown} n */
	const money = (n) => `₪${nf.format(Number(n) || 0)}`;
	/** @param {string} d */
	const fmtDate = (d) => (d ? d.split('-').reverse().slice(0, 2).join('.') : '');

	/** @param {string} c @param {any} r */
	const isLate = (c, r) =>
		(c === 'clients' && r.followUp && r.followUp <= today && r.stage !== 'לא רלוונטי') ||
		(c === 'tasks' && r.done !== 'בוצעה' && r.due && r.due <= today) ||
		(c === 'money' && r.status === 'טרם שולם' && r.due && r.due <= today) ||
		(c === 'products' && isLow(r));
	/** @param {any} r */
	const isLow = (r) => r.stock !== '' && r.minStock !== '' && Number(r.stock) <= Number(r.minStock);

	/** @param {string} c @param {any} r */
	function summary(c, r) {
		const parts =
			c === 'clients'
				? [
						r.phone,
						r.followUp && `לחזור ${fmtDate(r.followUp)}`,
						r.value && money(r.value),
						r.source
					]
				: c === 'suppliers'
					? [r.phone, r.contact, r.category, r.terms]
					: c === 'tasks'
						? [r.due && `${fmtDate(r.due)} ${r.time}`, r.party]
						: c === 'money'
							? [
									fmtDate(r.date),
									r.party,
									r.category,
									r.status === 'טרם שולם' && `⏳ לתשלום ${fmtDate(r.due)}`
								]
							: c === 'products'
								? [
										r.price !== '' && money(r.price),
										r.stock !== '' && `במלאי ${r.stock}`,
										isLow(r) && '⚠️ נגמר',
										r.supplier
									]
								: [fmtDate(r.date), money(quoteTotal(r)), `${r.lines?.length ?? 0} שורות`];
		return parts.filter(Boolean).join(' · ');
	}

	/** @param {string} c @param {any} r */
	const badge = (c, r) =>
		c === 'clients'
			? r.stage
			: c === 'quotes'
				? r.status
				: c === 'money'
					? `${r.kind === 'הוצאה' ? '−' : '+'}${money(r.amount)}`
					: c === 'tasks' && r.priority !== 'רגילה'
						? r.priority
						: '';

	const filterField = $derived(
		mod?.fields.find(
			(f) => f.key === { clients: 'stage', tasks: 'done', money: 'kind', quotes: 'status' }[mod.id]
		)
	);

	const list = $derived.by(() => {
		if (!mod) return [];
		const needle = q.trim().toLowerCase();
		const rows = crm[mod.id].filter(
			(r) =>
				(!filter || r[String(filterField?.key)] === filter) &&
				(!needle ||
					mod.fields.some((f) =>
						String(r[f.key] ?? '')
							.toLowerCase()
							.includes(needle)
					))
		);
		/** @param {any} r */
		const key = (r) =>
			mod.id === 'tasks'
				? `${r.done === 'בוצעה' ? 1 : 0}${r.due || '9999'}${r.time}`
				: mod.id === 'clients'
					? r.followUp || '9999'
					: '';
		if (mod.id === 'money') return rows.sort((a, b) => b.date.localeCompare(a.date));
		return rows.sort((a, b) => key(a).localeCompare(key(b)) || b.updatedAt - a.updatedAt);
	});

	// ── היום ──
	const urgent = $derived(
		['clients', 'tasks', 'money', 'products'].flatMap((c) =>
			crm[c].filter((r) => isLate(c, r)).map((r) => ({ c, r }))
		)
	);
	/** @param {string} m @param {string} kind */
	const sumMonth = (m, kind) =>
		crm.money
			.filter((r) => r.kind === kind && r.date.startsWith(m))
			.reduce((s, r) => s + (Number(r.amount) || 0), 0);
	/** @param {string} kind */
	const owed = (kind) =>
		crm.money
			.filter((r) => r.kind === kind && r.status === 'טרם שולם')
			.reduce((s, r) => s + (Number(r.amount) || 0), 0);
	const months = $derived(
		Array.from({ length: 6 }, (_, i) => {
			const [y, m] = month.split('-').map(Number);
			const d = new Date(Date.UTC(y, m - 1 - (5 - i), 1));
			const key = d.toISOString().slice(0, 7);
			return { key, in: sumMonth(key, 'הכנסה'), out: sumMonth(key, 'הוצאה') };
		})
	);
	const peak = $derived(Math.max(1, ...months.flatMap((m) => [m.in, m.out])));
	const isEmpty = $derived(COLLECTIONS.every((c) => !crm[c].length));

	// ── פעולות ──
	/** @param {string} phone @param {string} [text] */
	const waLink = (phone, text = '') => {
		const p = parsePhoneIL(phone);
		const t = text ? `?text=${encodeURIComponent(text)}` : '';
		return p.ok && p.kind !== 'landline' ? `https://wa.me/${p.wa}${t}` : '';
	};

	/** @param {any} r */
	function quoteText(r) {
		const lines = r.lines
			.map((/** @type {any} */ l) => `• ${l.desc} — ${Number(l.qty) || 1} × ${money(l.price)}`)
			.join('\n');
		return `הצעת מחיר עבור ${r.client} (${fmtDate(r.date)})\n\n${lines}\n\nסה"כ: ${money(quoteTotal(r))}\nתוקף: ${r.validDays || 14} ימים${r.notes ? `\n\n${r.notes}` : ''}`;
	}

	/** @param {any} r */
	async function copyQuote(r) {
		try {
			await navigator.clipboard.writeText(quoteText(r));
			notice = { kind: 'ok', text: 'ההצעה הועתקה — אפשר להדביק בכל מקום' };
		} catch {
			notice = { kind: 'error', text: 'הדפדפן לא אפשר להעתיק. נסו את כפתור הוואטסאפ.' };
		}
	}

	/** @param {any} r */
	function quoteToIncome(r) {
		edit('money', undefined, {
			title: `הצעת מחיר — ${r.client}`,
			amount: quoteTotal(r),
			party: r.client,
			status: 'טרם שולם',
			category: 'מכירה'
		});
		tab = 'money';
	}

	/** @param {any} r */
	const toCalendar = (r) =>
		downloadIcs({
			title: r.title,
			details: [r.party, r.notes].filter(Boolean).join('\n'),
			start: new Date(`${r.due}T${r.time || '09:00'}`).getTime(),
			minutes: 30,
			uid: r.id
		});

	/** @param {any} p */
	function pickProduct(p) {
		const found = crm.products.find((x) => x.name === p.desc);
		if (found && p.price === '') p.price = found.price;
	}

	// ── ייבוא וייצוא ──
	function exportCsv() {
		if (!mod) return;
		const rows = [
			mod.fields.map((f) => f.label),
			...list.map((r) => mod.fields.map((f) => r[f.key]))
		];
		download(`${mod.label}.csv`, toCsv(rows));
	}

	const backup = () =>
		download(
			`ניהול-עסק-${today}.json`,
			JSON.stringify($state.snapshot(crm), null, 1),
			'application/json'
		);

	/** @param {string} collection @param {any[]} raws */
	function importRecords(collection, raws) {
		const known = new Set(
			crm[collection].map(
				(r) =>
					String(r.phone ?? '').replace(/\D/g, '') || r[moduleById(collection)?.title ?? 'name']
			)
		);
		const added = [];
		let skipped = 0;
		for (const raw of raws) {
			const rec = cleanRecord(collection, { ...raw, id: newId() });
			const key =
				rec &&
				(String(rec.phone ?? '').replace(/\D/g, '') ||
					rec[moduleById(collection)?.title ?? 'name']);
			if (!rec || (rec.phone !== undefined && known.has(key))) skipped++;
			else {
				known.add(key);
				added.push(rec);
			}
		}
		if (added.length) commit({ upsert: { [collection]: added } });
		notice = {
			kind: added.length ? 'ok' : 'error',
			text: `נוספו ${added.length}${skipped ? `, דולגו ${skipped} (כבר קיימים או בלי שם)` : ''}`
		};
	}

	/** @param {Event & {currentTarget: HTMLInputElement}} e */
	async function importCsv(e) {
		const input = e.currentTarget;
		const file = input.files?.[0];
		input.value = '';
		if (!file || !mod) return;
		const [head, ...rows] = parseCsv(await file.text());
		// כותרות בעברית (כמו בייצוא) או באנגלית של אנשי קשר מגוגל
		const alias = /** @type {Record<string,string>} */ ({
			name: mod.title,
			'first name': mod.title,
			'phone 1 - value': 'phone',
			phone: 'phone',
			'e-mail 1 - value': 'email',
			email: 'email',
			שם: mod.title,
			טלפון: 'phone'
		});
		const keys = (head ?? []).map(
			(h) => mod.fields.find((f) => f.label === h.trim())?.key ?? alias[h.trim().toLowerCase()]
		);
		if (!keys.includes(mod.title)) {
			const title = mod.fields.find((f) => f.key === mod.title)?.label;
			notice = {
				kind: 'error',
				text: `בקובץ אין עמודה בשם "${title}". הוסיפו שורת כותרות ונסו שוב.`
			};
			return;
		}
		importRecords(
			mod.id,
			rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]]).filter(([k]) => k)))
		);
	}

	const sentToImport = $derived(
		(data.sent ?? []).filter(
			(/** @type {any} */ s) =>
				!crm.clients.some((c) => c.phone.replace(/\D/g, '') === s.phone.replace(/\D/g, ''))
		)
	);
	const importSent = () =>
		importRecords(
			'clients',
			sentToImport.map((/** @type {any} */ s) => ({
				name: s.name || s.phone,
				phone: s.phone,
				source: 'שיתוף הכרטיס'
			}))
		);

	// ── שורה חכמה: משפט חופשי (מוקלד או מוכתב) → רשומה ──
	let smart = $state('');
	let listening = $state(false);
	let canDictate = $state(false);
	let canContacts = $state(false);
	/** @type {any} הצעת מחיר שפתוחה כמסמך להדפסה */
	let doc = $state(null);

	$effect(() => {
		const w = /** @type {any} */ (window);
		canDictate = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
		canContacts = Boolean(w.navigator.contacts?.select);
	});
	// "נשמר" לא צריך להישאר על המסך; שגיאה נשארת עד שסוגרים
	$effect(() => {
		const n = notice;
		if (n?.kind !== 'ok') return;
		const t = setTimeout(() => notice === n && (notice = null), 3500);
		return () => clearTimeout(t);
	});
	// הטופס נפתח בראש הדף; מי שלחץ על רשומה בתחתית הרשימה חייב לראות אותו
	$effect(() => {
		if (draft) document.getElementById('crm-form')?.scrollIntoView({ behavior: 'smooth' });
	});

	const smartHit = $derived.by(() => {
		const hit = parseSmart(
			smart,
			today,
			[...crm.clients, ...crm.suppliers].map((r) => r.name)
		);
		const rec = hit && cleanRecord(hit.collection, { id: 'new', ...hit.preset });
		return hit && rec ? { ...hit, rec, mod: moduleById(hit.collection) } : null;
	});

	/** @param {SubmitEvent} e */
	function smartAdd(e) {
		e.preventDefault();
		if (!smartHit) return;
		const { collection, rec, mod: m } = smartHit;
		save(collection, { ...rec, id: newId(), createdAt: Date.now() });
		notice = { kind: 'ok', text: `נוסף ל${m?.label}: ${rec[m?.title ?? 'name']}` };
		smart = '';
	}

	function smartEdit() {
		if (!smartHit) return;
		edit(smartHit.collection, undefined, smartHit.preset);
		smart = '';
	}

	function dictate() {
		const w = /** @type {any} */ (window);
		const rec = new (w.SpeechRecognition || w.webkitSpeechRecognition)();
		rec.lang = 'he-IL';
		rec.interimResults = true;
		rec.onresult = (/** @type {any} */ e) =>
			(smart = Array.from(e.results, (/** @type {any} */ r) => r[0].transcript).join(''));
		rec.onerror = (/** @type {any} */ e) =>
			(notice = {
				kind: 'error',
				text:
					e.error === 'not-allowed' || e.error === 'service-not-allowed'
						? 'המיקרופון חסום. אשרו לאתר גישה למיקרופון בהגדרות הדפדפן, או הקלידו.'
						: 'לא שמענו כלום. לחצו שוב על 🎤 ודברו, או הקלידו.'
			});
		rec.onend = () => (listening = false);
		listening = true;
		rec.start();
	}

	async function pickContacts() {
		const c = tab;
		try {
			const picked = await /** @type {any} */ (navigator).contacts.select(['name', 'tel'], {
				multiple: true
			});
			if (picked.length)
				importRecords(
					c,
					picked.map((/** @type {any} */ p) => ({
						name: p.name?.[0] || p.tel?.[0] || '',
						phone: p.tel?.[0] || ''
					}))
				);
		} catch {
			notice = {
				kind: 'error',
				text: 'הטלפון לא פתח את אנשי הקשר. נסו שוב, או השתמשו ב"ייבוא" מקובץ.'
			};
		}
	}

	// ── פעולה בלחיצה אחת על מה שדורש טיפול ──
	/** @param {string} c @param {any} r */
	const quick = (c, r) =>
		c === 'tasks'
			? { label: '✓ בוצע', run: () => save(c, { ...r, done: 'בוצעה' }) }
			: c === 'money'
				? { label: '✓ שולם', run: () => save(c, { ...r, status: 'שולם' }) }
				: c === 'clients'
					? { label: '⏰ שבוע', run: () => save(c, { ...r, followUp: addDays(today, 7) }) }
					: null;

	/** תזכורת תשלום בוואטסאפ, כשהלקוח שמור עם נייד @param {any} r */
	const payReminder = (r) => {
		const c = crm.clients.find((x) => x.name === r.party);
		return c
			? waLink(
					c.phone,
					`היי ${c.name}, תזכורת ידידותית: נשאר לתשלום ${money(r.amount)} עבור ${r.title}. תודה!`
				)
			: '';
	};

	/** @param {any} r */
	async function shareQuote(r) {
		if (!navigator.share) return copyQuote(r);
		try {
			await navigator.share({ text: quoteText(r) });
		} catch {
			/* המשתמש סגר את חלון השיתוף */
		}
	}

	const INPUT =
		'w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';
	const BTN = 'rounded-lg px-3 py-1.5 text-sm font-bold transition disabled:opacity-40';
	const GHOST = `${BTN} border border-gray-700 bg-gray-900 text-gray-200 hover:bg-gray-800`;
	const PRIMARY = `${BTN} bg-blue-600 text-white hover:bg-blue-700`;
</script>

<svelte:head>
	<title>ניהול העסק — לקוחות, ספקים, משימות וכספים</title>
	<meta
		name="description"
		content="ניהול לקוחות, ספקים, משימות, הכנסות והוצאות, מלאי והצעות מחיר לבעלי עסקים"
	/>
</svelte:head>

<svelte:window
	onbeforeunload={(e) => unsaved.length && e.preventDefault()}
	onkeydown={(e) => e.key === 'Escape' && (doc = null)}
/>

{#if doc}
	<div
		id="quote-print"
		class="fixed inset-0 z-[2147483000] overflow-auto bg-white p-4 text-black"
		dir="rtl"
	>
		<div class="mx-auto max-w-2xl">
			<div class="mb-4 flex flex-wrap items-center gap-2 print:hidden">
				<button type="button" class={PRIMARY} onclick={() => window.print()}
					>🖨 הדפסה / שמירה כ-PDF</button
				>
				<button type="button" class={PRIMARY} onclick={() => shareQuote(doc)}>📤 שיתוף</button>
				{#if notice}<span class="text-sm">{notice.text}</span>{/if}
				<button
					type="button"
					class="{BTN} mr-auto border border-gray-400"
					onclick={() => (doc = null)}>✕ סגירה</button
				>
			</div>
			<div class="flex items-baseline justify-between border-b-2 border-black pb-2">
				<h2 class="text-2xl font-black">הצעת מחיר</h2>
				<span class="text-sm">{doc.date.split('-').reverse().join('.')}</span>
			</div>
			<p class="mt-2 text-sm">
				{#if data.user?.name}מאת: <b>{data.user.name}</b> ·
				{/if}לכבוד: <b>{doc.client}</b>
				{doc.phone}
			</p>
			<table class="mt-3 w-full border-collapse text-sm">
				<thead>
					<tr class="border-b border-gray-400 text-right">
						<th class="py-1">תיאור</th><th class="w-14">כמות</th><th class="w-20">מחיר</th><th
							class="w-24">סה"כ</th
						>
					</tr>
				</thead>
				<tbody>
					{#each doc.lines as l, i (i)}
						<tr class="border-b border-gray-200">
							<td class="py-1">{l.desc}</td><td>{Number(l.qty) || 1}</td><td>{money(l.price)}</td
							><td>{money((Number(l.qty) || 1) * (Number(l.price) || 0))}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="mt-2 text-left text-lg font-black">סה"כ {money(quoteTotal(doc))}</p>
			<p class="mt-2 text-sm">ההצעה בתוקף {doc.validDays || 14} ימים.</p>
			{#if doc.notes}<p class="mt-2 text-sm whitespace-pre-line">{doc.notes}</p>{/if}
			<p class="mt-6 text-xs text-gray-500">מסמך זה הוא הצעת מחיר ואינו חשבונית מס.</p>
		</div>
	</div>
{/if}

<main class="mx-auto max-w-4xl px-3 py-3" dir="rtl">
	<div class="mb-3 flex flex-wrap items-baseline gap-x-3">
		<h1 class="text-xl font-black">💼 ניהול העסק</h1>
		<p class="text-xs text-gray-400">לקוחות, ספקים, משימות וכספים. רק אתם רואים את הנתונים.</p>
	</div>

	{#if !data.signedIn}
		<div class="rounded-2xl border border-gray-800 bg-gray-900/50 p-6 text-center">
			<p class="mb-1 font-bold">צריך להתחבר כדי לנהל את העסק</p>
			<p class="mb-4 text-sm text-gray-400">
				הנתונים נשמרים בחשבון שלכם, זמינים מהנייד ומהמחשב, ואף אחד אחר לא רואה אותם. זה בחינם.
			</p>
			<a href="/auth/login?returnTo=%2Fmanage" class={PRIMARY}>התחברות / הרשמה</a>
		</div>
	{:else if data.loadFailed}
		<div class="rounded-2xl border border-red-500/30 bg-red-900/20 p-6 text-center text-red-200">
			<p class="mb-3">לא הצלחנו לטעון את הנתונים שלכם כרגע. הם לא נמחקו — נסו שוב בעוד רגע.</p>
			<a href="/manage" data-sveltekit-reload class={PRIMARY}>נסו שוב</a>
		</div>
	{:else}
		<nav class="mb-3 flex gap-1 overflow-x-auto pb-1">
			{#each TABS as t (t.id)}
				<button
					type="button"
					data-notip
					title={t.hint}
					onclick={() => go(t.id)}
					class="shrink-0 rounded-full px-3 py-1.5 text-sm font-bold {tab === t.id
						? 'bg-blue-600 text-white'
						: 'bg-gray-900 text-gray-300 hover:bg-gray-800'}"
				>
					{t.icon}
					{t.label}
					{#if crm[t.id]?.length}<span class="opacity-60">{crm[t.id].length}</span>{/if}
				</button>
			{/each}
		</nav>

		<form class="mb-2" onsubmit={smartAdd}>
			<div class="flex gap-1.5">
				<input
					class={INPUT}
					maxlength="200"
					enterkeyhint="done"
					aria-label="הוספה מהירה במשפט חופשי"
					placeholder="⚡ למשל: שילמתי 350 דלק"
					bind:value={smart}
				/>
				{#if canDictate}
					<button
						type="button"
						class="{GHOST} shrink-0"
						disabled={listening}
						aria-label="הכתבה בקול"
						onclick={dictate}>{listening ? '🔴' : '🎤'}</button
					>
				{/if}
				<button type="submit" class="{PRIMARY} shrink-0" disabled={!smartHit}>הוספה</button>
			</div>
			{#if listening}<p class="mt-1 text-xs text-rose-300">מקשיב… דברו עכשיו</p>{/if}
			{#if smartHit}
				<button type="button" class="mt-1 text-right text-xs text-blue-300" onclick={smartEdit}>
					{smartHit.mod?.icon}
					{smartHit.mod?.one}: <b>{smartHit.rec[smartHit.mod?.title ?? 'name']}</b>
					{badge(smartHit.collection, smartHit.rec)}
					{summary(smartHit.collection, smartHit.rec)} · ✏️ עריכה
				</button>
			{/if}
		</form>

		{#if notice}
			<div
				role="status"
				class="sticky top-20 z-30 mb-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm {notice.kind ===
				'ok'
					? 'border-green-500/30 bg-green-950 text-green-300'
					: 'border-amber-500/40 bg-amber-950 text-amber-200'}"
			>
				<span>{notice.text}</span>
				{#if unsaved.length && !saving}
					<button type="button" class={PRIMARY} onclick={flush}>נסו שוב</button>
				{:else}
					<button type="button" aria-label="סגירה" onclick={() => (notice = null)}>✕</button>
				{/if}
			</div>
		{/if}

		{#if draft && draftMod}
			<form
				novalidate
				onsubmit={submit}
				id="crm-form"
				class="mb-3 scroll-mt-24 rounded-2xl border border-blue-500/40 bg-gray-900/60 p-3"
			>
				<h2 class="mb-2 font-bold">{draftMod.icon} {draftMod.one}</h2>
				<div class="grid gap-2 sm:grid-cols-3">
					{#each draftMod.fields as f (f.key)}
						<label class="text-xs text-gray-400 {f.type === 'textarea' ? 'sm:col-span-3' : ''}">
							<span title={f.hint}>{f.label}{f.required ? ' *' : ''}</span>
							{#if f.type === 'textarea'}
								<textarea
									id="f-{f.key}"
									rows="3"
									maxlength="2000"
									class={INPUT}
									bind:value={draft[f.key]}
								></textarea>
							{:else if f.type === 'select'}
								<select id="f-{f.key}" class={INPUT} bind:value={draft[f.key]}>
									{#each f.options ?? [] as o (o)}<option value={o}>{o || '—'}</option>{/each}
								</select>
							{:else}
								<input
									id="f-{f.key}"
									type={f.type === 'number' || f.type === 'url' || f.type === 'email'
										? 'text'
										: f.type}
									inputmode={f.type === 'number'
										? 'decimal'
										: f.type === 'email'
											? 'email'
											: f.type === 'url'
												? 'url'
												: undefined}
									maxlength="200"
									list={f.suggest
										? `dl-${f.key}`
										: f.key === 'party' || f.key === 'client' || f.key === 'supplier'
											? `dl-${f.key}`
											: undefined}
									class={INPUT}
									value={draft[f.key]}
									oninput={(e) => (draft[f.key] = e.currentTarget.value)}
								/>
								{#if f.suggest}
									<datalist id="dl-{f.key}"
										>{#each f.suggest as s (s)}<option value={s}></option>{/each}</datalist
									>
								{/if}
							{/if}
						</label>
					{/each}
				</div>
				<datalist id="dl-party"
					>{#each [...crm.clients, ...crm.suppliers] as r (r.id)}<option value={r.name}
						></option>{/each}</datalist
				>
				<datalist id="dl-client"
					>{#each crm.clients as r (r.id)}<option value={r.name}></option>{/each}</datalist
				>
				<datalist id="dl-supplier"
					>{#each crm.suppliers as r (r.id)}<option value={r.name}></option>{/each}</datalist
				>

				{#if draftTab === 'quotes'}
					<div class="mt-3 space-y-1.5">
						<datalist id="dl-prod"
							>{#each crm.products as r (r.id)}<option value={r.name}></option>{/each}</datalist
						>
						{#each draft.lines as l, i (i)}
							<div class="flex gap-1.5">
								<input
									class={INPUT}
									placeholder="מוצר או שירות"
									list="dl-prod"
									maxlength="200"
									bind:value={l.desc}
									onchange={() => pickProduct(l)}
								/>
								<input
									class="{INPUT} !w-16"
									inputmode="decimal"
									aria-label="כמות"
									placeholder="כמות"
									value={l.qty}
									oninput={(e) => (l.qty = e.currentTarget.value)}
								/>
								<input
									class="{INPUT} !w-24"
									inputmode="decimal"
									aria-label="מחיר ליחידה"
									placeholder="מחיר"
									value={l.price}
									oninput={(e) => (l.price = e.currentTarget.value)}
								/>
								<button
									type="button"
									aria-label="מחיקת שורה"
									class={GHOST}
									onclick={() => draft.lines.splice(i, 1)}>✕</button
								>
							</div>
						{/each}
						<div class="flex items-center justify-between">
							{#if draft.lines.length < MAX_LINES}
								<button
									type="button"
									class={GHOST}
									onclick={() => draft.lines.push({ desc: '', qty: 1, price: '' })}>+ שורה</button
								>
							{:else}
								<span class="text-xs text-amber-300">אפשר עד {MAX_LINES} שורות בהצעה</span>
							{/if}
							<b
								>סה"כ {money(
									quoteTotal({
										lines: draft.lines.map((/** @type {any} */ l) => ({
											qty: toNumber(l.qty),
											price: toNumber(l.price)
										}))
									})
								)}</b
							>
						</div>
					</div>
				{/if}

				<div class="mt-3 flex flex-wrap items-center gap-2">
					<button type="submit" class={PRIMARY}>שמירה</button>
					<button type="button" class={GHOST} onclick={() => (draft = null)}>ביטול</button>
					{#if formError}<span role="alert" class="text-sm font-bold text-amber-300"
							>{formError}</span
						>{/if}
					{#if crm[draftTab].some((r) => r.id === draft.id)}
						<button
							type="button"
							class="{BTN} mr-auto text-red-300 hover:bg-red-950"
							onclick={() => remove(draftTab, draft)}>🗑 מחיקה</button
						>
					{/if}
				</div>
			</form>
		{/if}

		{#if tab === 'today'}
			<div class="mb-3 flex flex-wrap gap-1.5">
				{#each MODULES as m (m.id)}
					<button type="button" class={GHOST} onclick={() => edit(m.id)}>+ {m.one}</button>
				{/each}
			</div>

			{#if isEmpty}
				<p class="rounded-2xl border border-gray-800 bg-gray-900/50 p-4 text-sm text-gray-300">
					עוד אין כאן כלום. התחילו מלקוח אחד או ממשימה אחת, והמסך הזה יראה לכם מה דחוף, כמה הרווחתם
					החודש ומי חייב לכם.
				</p>
			{/if}
			{#if sentToImport.length}
				<button type="button" class="{PRIMARY} my-2" onclick={importSent}>
					⬇️ להוסיף ללקוחות את {sentToImport.length} האנשים ששלחתם להם את הכרטיס
				</button>
			{/if}

			{#if !isEmpty}
				<div class="mb-3 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
					{#each [['הכנסות החודש', money(sumMonth(month, 'הכנסה'))], ['הוצאות החודש', money(sumMonth(month, 'הוצאה'))], ['רווח החודש', money(sumMonth(month, 'הכנסה') - sumMonth(month, 'הוצאה'))], ['חייבים לכם', money(owed('הכנסה'))], ['אתם חייבים', money(owed('הוצאה'))]] as [label, value] (label)}
						<div class="rounded-xl border border-gray-800 bg-gray-900/50 p-2 text-center">
							<div class="text-xs text-gray-400">{label}</div>
							<div class="font-black">{value}</div>
						</div>
					{/each}
				</div>

				<h2 class="mb-1 text-sm font-bold text-gray-300">🔔 דורש טיפול</h2>
				{#if urgent.length}
					<ul class="mb-3 divide-y divide-gray-800 rounded-xl border border-amber-500/30">
						{#each urgent as { c, r } (c + r.id)}
							{@const act = quick(c, r)}
							<li class="flex items-center gap-1 pl-1.5">
								<button
									type="button"
									class="min-w-0 flex-1 px-3 py-1.5 text-right text-sm hover:bg-gray-900"
									onclick={() => edit(c, r)}
								>
									<div class="truncate">{moduleById(c)?.icon} <b>{r.name || r.title}</b></div>
									<div class="truncate text-xs text-gray-400">{summary(c, r)}</div>
								</button>
								{#if c === 'money' && r.kind === 'הכנסה' && payReminder(r)}
									<a
										class="{GHOST} shrink-0"
										href={payReminder(r)}
										target="_blank"
										rel="noopener"
										aria-label="תזכורת תשלום בוואטסאפ">💬</a
									>
								{/if}
								{#if act}
									<button type="button" class="{GHOST} shrink-0" onclick={act.run}
										>{act.label}</button
									>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="mb-3 text-sm text-gray-500">אין כרגע דברים דחופים 🎉</p>
				{/if}

				<div class="grid gap-3 sm:grid-cols-2">
					<div class="rounded-xl border border-gray-800 p-3">
						<h2 class="mb-2 text-sm font-bold text-gray-300">
							📈 6 חודשים: <span class="text-green-400">הכנסות</span> /
							<span class="text-rose-400">הוצאות</span>
						</h2>
						<div class="flex h-20 items-end gap-2" dir="ltr">
							{#each months as m (m.key)}
								<div
									class="flex flex-1 flex-col items-center"
									title="{m.key}: {money(m.in)} / {money(m.out)}"
									data-notip
								>
									<div class="flex h-16 items-end gap-0.5">
										<div
											class="w-2.5 rounded-t bg-green-500"
											style:height="{(m.in / peak) * 100}%"
										></div>
										<div
											class="w-2.5 rounded-t bg-rose-500"
											style:height="{(m.out / peak) * 100}%"
										></div>
									</div>
									<span class="text-[10px] text-gray-500">{m.key.slice(5)}</span>
								</div>
							{/each}
						</div>
					</div>
					<div class="rounded-xl border border-gray-800 p-3">
						<h2 class="mb-2 text-sm font-bold text-gray-300">🎯 לקוחות לפי שלב</h2>
						{#each CLIENT_STAGES as stage (stage)}
							{@const n = crm.clients.filter((r) => r.stage === stage).length}
							<button
								type="button"
								class="flex w-full items-center gap-2 text-xs"
								onclick={() => {
									go('clients');
									filter = stage;
								}}
							>
								<span class="w-24 text-right">{stage}</span>
								<span
									class="h-2 rounded bg-blue-500"
									style:width="{(n / Math.max(1, crm.clients.length)) * 55}%"
								></span>
								<span class="text-gray-400">{n}</span>
							</button>
						{/each}
					</div>
				</div>
				<button
					type="button"
					class="{GHOST} mt-3"
					onclick={backup}
					title="קובץ עם כל הנתונים שלכם, לשמירה אצלכם">⬇️ גיבוי כל הנתונים</button
				>
			{/if}
		{:else if mod}
			<div class="mb-2 flex flex-wrap items-center gap-1.5">
				<button type="button" class={PRIMARY} onclick={() => edit(mod.id)}>+ {mod.one}</button>
				<input type="search" class="{INPUT} !w-40 flex-1" placeholder="חיפוש…" bind:value={q} />
				{#if filterField}
					<select class="{INPUT} !w-auto" aria-label={filterField.label} bind:value={filter}>
						<option value="">הכל</option>
						{#each filterField.options ?? [] as o (o)}<option value={o}>{o}</option>{/each}
					</select>
				{/if}
				<button
					type="button"
					class={GHOST}
					disabled={!list.length}
					onclick={exportCsv}
					title="קובץ שנפתח באקסל">⬇️ אקסל</button
				>
				{#if mod.id === 'clients' || mod.id === 'suppliers' || mod.id === 'products'}
					<label
						class="{GHOST} cursor-pointer"
						title="קובץ CSV מאקסל או מאנשי הקשר של גוגל. שורה ראשונה = כותרות"
					>
						⬆️ ייבוא
						<input type="file" accept=".csv,text/csv" class="hidden" onchange={importCsv} />
					</label>
				{/if}
				{#if canContacts && (mod.id === 'clients' || mod.id === 'suppliers')}
					<button type="button" class={GHOST} onclick={pickContacts}>📱 מאנשי הקשר</button>
				{/if}
			</div>
			{#if mod.id === 'clients' && sentToImport.length}
				<button type="button" class="{GHOST} mb-2" onclick={importSent}
					>⬇️ ייבוא {sentToImport.length} מ"למי שלחתי"</button
				>
			{/if}

			{#if !list.length}
				<p class="rounded-2xl border border-gray-800 bg-gray-900/50 p-4 text-sm text-gray-300">
					{q || filter
						? 'אין תוצאות לחיפוש או לסינון הזה.'
						: `${mod.hint}. לחצו "+ ${mod.one}" כדי להתחיל.`}
				</p>
			{:else}
				<ul class="divide-y divide-gray-800 rounded-xl border border-gray-800">
					{#each list as r (r.id)}
						<li
							class="flex items-center gap-2 px-2 py-1.5 {isLate(mod.id, r)
								? 'bg-amber-950/30'
								: ''}"
						>
							{#if mod.id === 'tasks'}
								<input
									type="checkbox"
									class="h-5 w-5 shrink-0"
									aria-label="בוצעה"
									checked={r.done === 'בוצעה'}
									onchange={() =>
										save('tasks', { ...r, done: r.done === 'בוצעה' ? 'פתוחה' : 'בוצעה' })}
								/>
							{/if}
							<button
								type="button"
								class="min-w-0 flex-1 text-right"
								onclick={() => edit(mod.id, r)}
							>
								<div
									class="truncate text-sm font-bold {r.done === 'בוצעה'
										? 'text-gray-500 line-through'
										: ''}"
								>
									{r[mod.title]}
									{#if badge(mod.id, r)}
										<span
											class="mr-1 rounded-full bg-gray-800 px-2 py-0.5 text-xs font-normal {r.kind ===
											'הוצאה'
												? 'text-rose-300'
												: r.kind === 'הכנסה'
													? 'text-green-300'
													: 'text-gray-300'}">{badge(mod.id, r)}</span
										>
									{/if}
								</div>
								<div class="truncate text-xs text-gray-400">{summary(mod.id, r)}</div>
							</button>
							<div class="flex shrink-0 gap-1">
								{#if mod.id === 'quotes'}
									{#if waLink(r.phone)}
										<a
											class={GHOST}
											href={waLink(r.phone, quoteText(r))}
											target="_blank"
											rel="noopener"
											title="שליחת ההצעה בוואטסאפ">💬</a
										>
									{/if}
									<button
										type="button"
										class={GHOST}
										onclick={() => {
											notice = null;
											doc = r;
										}}
										title="מסמך להדפסה, PDF ושיתוף">📄</button
									>
									{#if r.status === 'אושרה'}
										<button
											type="button"
											class={GHOST}
											onclick={() => quoteToIncome(r)}
											title="רישום ההצעה כהכנסה">💰</button
										>
									{/if}
								{:else if mod.id === 'money' && r.status === 'טרם שולם'}
									{#if r.kind === 'הכנסה' && payReminder(r)}
										<a
											class={GHOST}
											href={payReminder(r)}
											target="_blank"
											rel="noopener"
											aria-label="תזכורת תשלום בוואטסאפ">💬</a
										>
									{/if}
									<button type="button" class={GHOST} onclick={() => quick('money', r)?.run()}
										>✓ שולם</button
									>
								{:else if r.phone}
									<a class={GHOST} href="tel:{r.phone}" aria-label="חיוג">📞</a>
									{#if waLink(r.phone)}
										<a
											class={GHOST}
											href={waLink(r.phone)}
											target="_blank"
											rel="noopener"
											aria-label="וואטסאפ">💬</a
										>
									{/if}
								{/if}
								{#if mod.id === 'tasks' && r.due && r.done !== 'בוצעה'}
									<button
										type="button"
										class={GHOST}
										onclick={() => toCalendar(r)}
										title="הוספה ליומן בטלפון, עם התראה">📅</button
									>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	{/if}
</main>

<style>
	/* הדפסת הצעת מחיר: רק המסמך, בלי שאר הדף */
	@media print {
		:global(body:has(#quote-print)) {
			height: 100vh;
			overflow: hidden;
			background: #fff;
		}
		:global(body:has(#quote-print) *) {
			visibility: hidden;
		}
		:global(#quote-print),
		:global(#quote-print *) {
			visibility: visible !important;
		}
		:global(#quote-print) {
			position: absolute;
			overflow: visible;
		}
	}
</style>
