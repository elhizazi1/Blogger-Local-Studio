<div align="center">
  <img src="docs/assets/oauth-logo.png" alt="Blogger Local Studio" width="96" height="96" />
  <h1>Blogger Local Studio</h1>
  <p><strong>طوّر محلياً، عاين بثقة، وانشر حين تكون جاهزاً.</strong></p>
  <p>بيئة تطوير مستقلة لقوالب Blogger، تعمل محلياً أولاً.</p>
  <p>
    <a href="https://github.com/elhizazi1/Blogger-Local-Studio/releases"><img alt="الإصدارات" src="https://img.shields.io/github/v/release/elhizazi1/Blogger-Local-Studio?style=flat-square&amp;color=299e94&amp;label=release" /></a>
    <a href="LICENSE"><img alt="رخصة MIT" src="https://img.shields.io/badge/License-MIT-299e94?style=flat-square" /></a>
    <img alt="Node.js 20.11+" src="https://img.shields.io/badge/Node.js-20.11%2B-299e94?style=flat-square&amp;logo=node.js&amp;logoColor=white" />
    <img alt="Android والحاسوب" src="https://img.shields.io/badge/Android%20%2F%20Desktop-299e94?style=flat-square&amp;logo=android&amp;logoColor=white" />
    <a href="https://www.npmjs.com/package/blogger-local-studio"><img alt="إصدار npm" src="https://img.shields.io/npm/v/blogger-local-studio?style=flat-square&amp;color=299e94&amp;logo=npm&amp;label=npm" /></a>
    <a href="https://www.npmjs.com/package/blogger-local-studio"><img alt="تنزيلات npm الشهرية" src="https://img.shields.io/npm/dm/blogger-local-studio?style=flat-square&amp;color=299e94&amp;label=npm%20downloads" /></a>
  </p>
  <p>
    <a href="https://studio.siwane.xyz/ar/"><strong>الموقع الرسمي</strong></a> ·
    <a href="https://github.com/elhizazi1/Blogger-Local-Studio/releases"><strong>التنزيل</strong></a> ·
    <a href="https://www.npmjs.com/package/blogger-local-studio"><strong>npm</strong></a> ·
    <a href="docs/USER-GUIDE.ar.md">دليل الاستخدام</a> ·
    <a href="README.md">English</a>
  </p>
</div>

![معاينة حقيقية لواجهة Blogger Local Studio على الحاسوب](docs/assets/desktop.webp)

## مساحة عمل متكاملة على جهازك

صمّم قوالب XML واختبرها محلياً دون تثبيتها على مدونة منشورة. استورد قالباً تملك حق استعماله، وحرّر المحتوى المحلي، وعاين النتيجة قبل تصدير القالب. لا يتطلب العمل المحلي حساب Google.

| مساحة العمل | الإمكانات |
| --- | --- |
| **المعاينة** | معاينة الرئيسية والمقالات والصفحات والتصنيفات والأرشيف والبحث والأخطاء بأحجام شاشات مختلفة. |
| **التخطيط البصري** | سحب الأدوات المدعومة وتعديل إعداداتها ونسخها وإخفاؤها، مع ملء الشاشة والتكبير باللمس. |
| **تخصيص المظهر** | تعديل متغيرات القالب باستخدام عجلة الألوان وقيم الألوان الدقيقة وأدوات الخطوط والأحجام، والتراجع والتقدم والنسخ الاحتياطية. |
| **محرر XML** | تلوين XML وCSS وJavaScript، والبحث عن الوسوم والانتقال إلى سطر والتفاف النص وفحص التوافق. |
| **المقالات والصفحات** | كتابة مسودات محلية بوضع الكتابة أو HTML، ومعاينة المحتوى قبل الحفظ وإدارة بياناته دون نشره على Blogger. |
| **أدوات التطوير** | فحص الخلاصات والموارد وتقديرات SEO والأداء، وإدارة المشاريع والنسخ الاحتياطية والإضافات وحزم اللغات. |
| **حساب Blogger** | ربط حساب Google اختيارياً لاستيراد محتوى مدونة محددة واستعمال وظائف Blogger API المدعومة. |

<div align="center">
  <img src="docs/assets/mobile.webp" alt="محرّر XML الملوّن على الهاتف في الوضع الداكن" width="280" />
  <img src="docs/assets/editor-mobile.webp" alt="محرّر المقالات بالعربية مع أيقونات منسقة" width="280" />
  <p><em>واجهات حقيقية على الهاتف · الوضع الفاتح والداكن · العربية والإنجليزية</em></p>
</div>

## بدء الاستخدام

يلزم **Node.js 20.11 أو أحدث**، ويُفضّل إصدار LTS مدعوم. لا يعتمد Studio نفسه على حزم npm خارجية.

### الخيار الأول · التثبيت عبر npm (موصى به)

ثبّت [الحزمة الرسمية العامة على npm](https://www.npmjs.com/package/blogger-local-studio) مرة واحدة على جهازك. لا يتطلب التثبيت حساب npm أو تسجيل الدخول إلى GitHub.

```sh
npm install -g blogger-local-studio
bls --version
```

من مجلد مشروعك، شغّل Studio باستخدام قالب Blogger XML موجود أو أنشئ مشروعاً جديداً:

```sh
bls init
bls start
```

إذا كان مجلدك يحتوي على قالب بالفعل، استخدم الأمر `bls start` مباشرة. راجع [دليل CLI](docs/PROJECT-CLI.md) لاختيار القالب والخيارات المتقدمة.

افتح **http://127.0.0.1:4173/** للبدء. لتحديث Studio لاحقاً، استخدم `npm install -g blogger-local-studio@latest`.

### الخيار الثاني · ملف ZIP

نزّل المشروع النظيف من [GitHub Releases](https://github.com/elhizazi1/Blogger-Local-Studio/releases)، وفك ضغطه في مجلد جديد، ثم شغّل:

```sh
npm start
```

افتح **http://127.0.0.1:4173/** في المتصفح. يعمل Studio دون اتصال افتراضياً، ويضم ستة قوالب عرض أصلية ومقالات تجريبية خيالية، أو يمكنك استيراد قالب Blogger الخاص بك.

### الخيار الثالث · إصدارات GitHub وGitHub Packages

نزّل حزمة الإصدار إلى مجلدك الحالي:

```sh
npm install -g ./blogger-local-studio-1.0.0.tgz
bls --version
```

في مجلد مشروع مستقل، أنشئ قالباً مبدئياً أو استخدم ملف XML موجوداً:

```sh
bls init
bls start
```

راجع [دليل CLI ومجلدات المشاريع](docs/PROJECT-CLI.md) لاختيار ملف القالب أو تغيير المنفذ والاستيراد والتصدير. تُوزّع الحزمة ذات النطاق المحدد عبر [GitHub Packages](https://github.com/elhizazi1/Blogger-Local-Studio/pkgs/npm/blogger-local-studio) ويتطلب التثبيت من السجل المصادقة؛ أما ملف الحزمة في Releases فلا يتطلب ذلك.

### التطوير من هاتف Android · RawanIDE وTermux

[RawanIDE](https://github.com/elhizazi1/RawanIDE) تطبيق مساعد اختياري لتحرير المشاريع وتشغيل الطرفية عبر Termux ومعاينة الخادم المحلي. [نزّل RawanIDE](https://github.com/elhizazi1/RawanIDE/releases)، وثبّت Node.js في Termux، ثم استخدم الأوامر نفسها. استخدم متصفح النظام عند تفويض حساب Google. لا يحتاج العمل داخل المجلد الخاص بـTermux إلى صلاحيات root أو الوصول إلى الذاكرة المشتركة.

## العمل محلياً والاتصال عند الحاجة

```sh
npm run start:online
# or: bls start --online
```

اربط حساب Google من أدوات التطوير ← حساب Blogger عند الحاجة إلى استيراد محتوى مدونتك أو إدارته. لا يتطلب مسار الدخول المعتاد إنشاء API Key أو Client Secret شخصي. تُحفظ رموز الدخول في مجلد المستخدم الخاص.

زر النشر المحلي **لا ينشر على Blogger**. استخدم أدوات حساب Blogger المنفصلة للنشر المباشر. لا تعرض API ملف XML الأصلي للقالب ولا تسمح بتعديل وصف البحث والرابط الدائم؛ استخدم واجهة Blogger الرسمية لتلك العمليات. وقد تحتاج الخدمات الخارجية إلى اتصال مستقل.

## التوثيق

| الدليل | المحتوى |
| --- | --- |
| [دليل الاستخدام](docs/USER-GUIDE.ar.md) · [English](docs/USER-GUIDE.md) | الميزات ومسار العمل والقيود المعروفة. |
| [CLI ومجلدات المشاريع](docs/PROJECT-CLI.md) | التثبيت وإدارة الملفات والاستيراد والتصدير. |
| [الترقية الآمنة](docs/UPGRADING.md) | تحديث المحرّك دون فقدان ملفات العمل. |
| [توافق القوالب](docs/COMPATIBILITY.md) | اختبارات قابلة للإعادة وحدود المحاكاة. |
| [Plugin SDK](docs/PLUGIN-SDK.md) | بناء إضافات محلية بصلاحيات محددة. |
| [حزم اللغات](docs/LANGUAGE-PACKS.md) | ترجمة واجهة Studio وإضافة لغات المجتمع. |
| [سجل التغييرات](CHANGELOG.md) | تفاصيل الإصدارات. |

## شارك في تطوير المشروع

نرحب بمساهمات المطورين والمستخدمين: تقارير توافق القوالب، وحزم اللغات، والإضافات، وتحسينات الوصول والتوثيق والمحرك. ابدأ من [دليل المساهمة](CONTRIBUTING.md) أو [أرسل تقريراً أو اقتراحاً](https://github.com/elhizazi1/Blogger-Local-Studio/issues/new/choose).

```sh
npm run check
npm test
npm run verify:gallery
npm run verify:templates
```

يدعم Studio جزءاً واسعاً من لغة قوالب Blogger، لكن نجاح المعاينة محلياً لا يعني ضمان توافق كل القوالب أو قبولها لدى Google. اختبر القالب المصدّر على مدونة اختبار قبل تطبيقه على مدونة فعلية. لا تشارك القوالب المحمية أو بيانات المدونات الخاصة ورموز الدخول.

<div align="center">
  <strong>لمطوري Blogger · مشروع من Siwane</strong>
  <p><a href="https://studio.siwane.xyz/ar/">الموقع</a> · <a href="SUPPORT.md">الدعم</a> · <a href="SECURITY.md">الأمان</a> · <a href="https://studio.siwane.xyz/ar/privacy.html">الخصوصية</a> · <a href="https://studio.siwane.xyz/ar/terms.html">الشروط</a></p>
  <p>مرخص تحت رخصة <a href="LICENSE">MIT</a>. راجع <a href="THIRD_PARTY_NOTICES.md">إشعارات الجهات الخارجية</a>. Blogger علامة تجارية لـGoogle، وهذا مشروع مستقل.</p>
</div>
