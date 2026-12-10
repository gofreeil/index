<script>
	// Google בוחר לבד את החשבון הראשי במכשיר, ומי שיש לו כמה חשבונות Google לא
	// מקבל בחירה (כך אדמין נכנס בטעות לחשבון ישן בלי הרשאות). הקישור פותח את
	// בוחר החשבונות של Google (prompt=select_account) ושולח את הטוקן לשרת.
	import * as publicVars from '$env/static/public';
	const CLIENT_ID = publicVars['PUBLIC_GOOGLE_CLIENT_ID'] || '';

	/** @type {{ onSuccess: () => void, onError: (msg: string) => void }} */
	let { onSuccess, onError } = $props();
	let busy = $state(false);

	function pick() {
		const oauth2 = /** @type {any} */ (window).google?.accounts?.oauth2;
		if (!oauth2) {
			onError('Google עדיין נטען — נסו שוב בעוד רגע.');
			return;
		}
		busy = true;
		oauth2
			.initTokenClient({
				client_id: CLIENT_ID,
				scope: 'openid email profile',
				prompt: 'select_account',
				/** @param {any} r */
				callback: async (r) => {
					try {
						if (!r?.access_token) throw new Error('no token');
						const res = await fetch('/api/auth/google', {
							method: 'POST',
							headers: { 'Content-Type': 'application/json' },
							body: JSON.stringify({ accessToken: r.access_token })
						});
						const result = await res.json().catch(() => ({}));
						if (result.success) onSuccess();
						else onError(result.error || 'ההתחברות עם Google נכשלה — נסו שוב.');
					} catch {
						onError('ההתחברות עם Google לא הושלמה — נסו שוב.');
					} finally {
						busy = false;
					}
				},
				error_callback: () => {
					busy = false;
				}
			})
			.requestAccessToken();
	}
</script>

{#if CLIENT_ID}
	<button
		type="button"
		onclick={pick}
		disabled={busy}
		title="יש לכם כמה חשבונות Google? Google בוחר לבד את החשבון הראשי בטלפון. כאן בוחרים בעצמכם, או מוסיפים חשבון שלא מופיע"
		class="mx-auto block cursor-pointer text-xs text-gray-500 underline hover:text-gray-700 disabled:opacity-50 dark:text-gray-400 dark:hover:text-gray-200"
	>
		{busy ? 'פותח את Google…' : 'בחר חשבון Google'}
	</button>
{/if}
