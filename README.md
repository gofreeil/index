# sv

Everything you need to build a Svelte project, powered by [`sv`](https://github.com/sveltejs/cli).

## Creating a project

If you're seeing this, you've probably already done this step. Congrats!

```sh
# create a new project in the current directory
npx sv create

# create a new project in my-app
npx sv create my-app
```

## Developing

Once you've created a project and installed dependencies with `npm install` (or `pnpm install` or `yarn`), start a development server:

```sh
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Building

To create a production version of your app:

```sh
npm run build
```

You can preview the production build with `npm run preview`.

> To deploy your app, you may need to install an [adapter](https://svelte.dev/docs/kit/adapters) for your target environment.

## /manage — ניהול העסק: מה נוסף ב-2027-01-01 ומה לא נבדק

- שורה חכמה (`src/lib/manage/smart.js`, בדיקה: `node src/lib/manage/smart.test.mjs`): משפט חופשי הופך ללקוח / משימה / תנועה. כללים קבועים, לא מודל שפה.
- הכתבה בקול (🎤), ייבוא מאנשי הקשר של הטלפון (📱, אנדרואיד כרום בלבד), "✓ שולם / ✓ בוצע / ⏰ שבוע", תזכורת תשלום בוואטסאפ, הצעת מחיר כמסמך להדפסה / PDF / שיתוף.
- נבדק: טלפון מדומה 390px ומחשב, עם נתוני דמה, מול שרת מקומי.
- לא נבדק: טלפון אמיתי (אייפון / אנדרואיד), הכתבה בקול בפועל, בורר אנשי הקשר האמיתי, חלון ההדפסה של הטלפון, ופרודקשן עם חשבון מחובר.

## סרטון תדמית מחירות TV (2027-01-01)

- שדה הסרטון בכרטיס מקבל קישור מחירות TV (`tv.gofreeil.com/video/<id>`) או מיוטיוב; הזיהוי ב-`src/lib/videoEmbed.js` (בדיקה: `node src/lib/videoEmbed.test.mjs`). בעל הכרטיס רואה מתחת לסרטון איך לבקש שידור בכל ערוצי הרשת.
- נבדק: טלפון מדומה 390px מול שרת מקומי, כבעל כרטיס, עם סרטון TV ועם יוטיוב.
- לא נבדק: טלפון אמיתי, שמירת קישור TV בטופס בפרודקשן, ובקשת שידור בפועל ב-TV.
- העלאה ישירה (2027-01-01): בטופס עריכת הכרטיסייה יש "העלאת סרטון מהמכשיר". הקובץ עולה בחלקים מהדפדפן ל-TV (`src/lib/tvUploadClient.js`, בדיקה: `node src/lib/tvUploadClient.test.mjs`) עם כרטיס חתום מ-`/api/tv-upload` (`TV_UPLOAD_SECRET` ב-Vercel). צד ה-TV והמגבלות: `TV/server-scripts/basicedit/BIZ-UPLOAD.md`. נבדק מול ה-TV האמיתי מדפדפן בטלפון מדומה; לא נבדק בפרודקשן עם בעל עסק מחובר, ולא בטלפון אמיתי.
- לא נבנה: העלאה בטופס "הוסף עסק" (רק אחרי שהעסק קיים), וחבילת "פרסומת בטלוויזיה" בבילדר.
