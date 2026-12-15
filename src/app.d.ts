// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			user: { id: string; name: string; email: string; app_role: string | null; avatar?: string } | null;
			/** "צפה כ…" (lib/server/viewAs.js): הזהות האמיתית של המנהל/ת בזמן צפייה */
			realUser?: { id: string; name: string; email: string; app_role: string | null; avatar?: string } | null;
			/** "צפה כ…": איך צופים בבקשה הזאת — גולש מחובר או אורח. לקריאה בלבד */
			viewAs?: { mode: 'member' | 'guest'; name: string };
		}
		interface PageData {
			user?: { id: string; name: string; email: string; app_role: string | null } | null;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
