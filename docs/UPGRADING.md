# Safe upgrades / الترقية الآمنة

Keep an independent backup of your project before upgrading. Studio source archives and npm packages do not include your working theme, drafts, credentials, installed extensions or archive library. The upgrade process must not overwrite them.

## Installed CLI

1. Stop the local server with Ctrl+C.
2. Back up the trusted project directory (including its active XML and .bls/ state). Keep the backup private.
3. Install the new local tarball with `npm install -g ./blogger-local-studio-1.0.0.tgz` (use the actual downloaded filename).
4. Return to the same project directory, then run `bls start` or `bls start --online`. Confirm the expected theme, content and installed plugins before continuing.

The Studio engine is updated independently of the project. Do not replace or reset .bls/ or your source XML to upgrade.

## Running directly from a source ZIP

For a fresh installation, extract the archive into an empty directory and run `npm start`. For an existing installation, stop the server and back up the whole working directory before copying updated source files. Do not remove the runtime data directories (including fixtures/data/, fixtures/templates/, .bls-*/, plugins/, plugin-library/ or exports/), and do not commit them to a public repository.

Do not extract or copy a new release over a running server: the browser can load updated HTML and scripts while the old Node.js process still exposes the old API. If a new feature reports an unknown API route, stop the running engine, start from the correct updated installation, and reopen the Studio at the displayed address. This does not require deleting project data or signing out.

Prefer the global bls CLI if you want to keep the engine separate from your working projects. Keep OAuth configuration and tokens private. The source ZIP startup now uses the same private account directory as the installed CLI. Existing project-local .bls-auth/ files are not copied or deleted automatically. Reauthorize using your own Google account from the system browser, and keep any old account files private (they can be removed manually after confirming the new sign-in). Never share credentials or a working state backup.

## Plugin updates

A plugin ZIP is distinct from an installed plugin. Keeping a ZIP in the library does not execute it. Inspect the new version before enabling it. To update an existing plugin, close and remove the installed version, install the new version from the library or ZIP, review its current permissions, and enable it explicitly. Old archived ZIPs remain available unless you remove them independently.

## بالعربية

- أوقف المحرّك أولاً، واحتفظ بنسخة احتياطية خاصة لمجلد العمل. لا تنسخ إصداراً جديداً أثناء تشغيل المحرّك: قد تظهر واجهة جديدة مرتبطة بخادم قديم. عند ظهور مسار API غير معروف بعد الترقية، أوقف الخادم وشغّله من النسخة الجديدة ثم افتح العنوان المعروض من جديد، دون حذف بيانات المشروع أو تسجيل الخروج.
- إذا ثبّت Studio بحزمة bls، ثبّت الحزمة الجديدة ثم شغّل Studio من مجلد المشروع نفسه؛ لا تستبدل XML النشط أو مجلد الحالة .bls/.
- إذا كنت تستعمل ZIP المصدر مباشرة، احفظ القالب والبيانات المحلية والخزانة والإضافات المثبتة قبل نسخ ملفات المحرّك الجديدة. لا تحذف ملفات العمل أو تشارك بيانات الدخول والنسخ الخاصة.
- تُحدّث الإضافات بشكل صريح: أزل النسخة المثبتة ثم ثبّت النسخة الجديدة وراجع صلاحياتها. لا يؤدي حذف الإضافة المثبتة إلى حذف ZIP المحفوظ في الخزانة.
