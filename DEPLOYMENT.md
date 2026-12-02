# تجهيز ونشر بديل

## Cloudflare Pages + Supabase

### إعداد قاعدة البيانات الحالية

1. من Supabase SQL Editor تحقق من مخطط المشروع بالأمر `select version_num from public.alembic_version;`. نسخة TypeScript تستخدم جداول PostgreSQL الحالية حتى الترحيل `0009_custom_roles`. للمشروع الفارغ فقط، طبّق [المخطط الأساسي](deploy/schema.sql) أولًا.
2. نفّذ [ترحيل مصادقة Pages](deploy/cloudflare-auth.sql) مرة واحدة. يضيف جدول تحديد محاولات الدخول دون تعديل بيانات المدارس أو الحسابات.
3. أنشئ إعداد **Hyperdrive** من لوحة Cloudflare باستخدام تفاصيل **Direct connection** من Supabase. عطّل **Query caching** لهذا الإعداد حتى تقرأ الطلبات حالة الصلاحيات والجلسات والتكليفات مباشرة بعد التعديل. اختر مستخدم PostgreSQL يملك الصلاحيات اللازمة لجداول بديل ومفاتيح التسلسل. بيانات الاتصال تبقى في Hyperdrive.
4. إذا كان Data API في Supabase مفعّلًا، راجع إعدادات RLS والمنح لجداول التطبيق الخاصة. يستخدم هذا المسار اتصال PostgreSQL المباشر عبر Hyperdrive، ويمكن تعطيل Data API إن لم يكن مشروع آخر يعتمد عليه.

### نشر خدمة المعالجة في Supabase

تشغّل خدمة `badil-compute` تجزئة كلمات المرور وتحليل ملفات الجدول ضمن ميزانية المعالجة في Supabase. تعمل بقية المسارات من Pages Functions. اختر سرًا عشوائيًا من 32 حرفًا على الأقل وأضفه بالاسم `BADIL_COMPUTE_SECRET` إلى أسرار Edge Functions. استخدم القيمة نفسها في Cloudflare.

```sh
npx supabase login
npx supabase functions deploy badil-compute --project-ref YOUR_PROJECT_REF --use-api
```

إعداد الوظيفة في [supabase/config.toml](supabase/config.toml) يجعلها تعتمد على السر المخصص الذي يتحقق منه الكود من جهة الخادم. يظل السر في Cloudflare وSupabase.

### نشر Pages من GitHub

1. اربط الريبو من **Workers & Pages** واختر **Pages**. اجعل **Framework preset** ‏`None`، وأبقِ مجلد الجذر فارغًا، واضبط **Build command** على `npm run build` و**Build output directory** على `frontend`. أضف `NODE_VERSION=22` إلى متغيرات البناء إذا كانت نسخة Node الافتراضية أقدم.
2. في إعدادات Pages Functions اضبط **Compatibility date** على `2026-12-02` وأضف `nodejs_compat`. أضف ربط Hyperdrive بالاسم `HYPERDRIVE` في بيئة الإنتاج. اضبط بيئات المعاينة على قاعدة منفصلة إذا احتجت بيانات تجريبية.
3. أضف القيم الآتية من **Variables and Secrets** ثم أعد النشر.

| الاسم | القيمة |
| --- | --- |
| `SESSION_SECRET` | سر التطبيق الحالي للحفاظ على توافق الجلسات والدعوات، أو سر عشوائي جديد بطول 32 حرفًا على الأقل. |
| `LICENSE_HASH_SECRET` | سر مفاتيح التفعيل الحالي للحفاظ على صلاحية المفاتيح المرسلة. إذا كانت النسخة القديمة تستخدم سر الجلسات عبر الإعداد الافتراضي، اترك هذه القيمة فارغة للحفاظ على التوافق. |
| `SUPABASE_PROJECT_URL` | عنوان مشروع Supabase بصيغة `https://YOUR_PROJECT_REF.supabase.co`. |
| `BADIL_COMPUTE_SECRET` | القيمة نفسها التي أضفتها إلى خدمة المعالجة في Supabase. |
| `REGISTRATION_ENABLED` | `true` لعرض إنشاء حساب جديد. إذا كان مضبوطًا على `false` في Cloudflare من النسخة السابقة، غيّره إلى `true`. |
| `EMAIL_PROVIDER` | `gmail_smtp` لاستخدام SMTP، أو `gmail_api` لاستخدام إعداد OAuth الحالي. |
| `EMAIL_FROM` | عنوان Gmail الكامل للحساب المرسل. |
| `GMAIL_APP_PASSWORD` | كلمة مرور تطبيق من Google. أضفها كـ **Secret** عند استخدام `gmail_smtp`. |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | إعدادات OAuth للخيار `gmail_api`. |
| `PUBLIC_APP_URL` | عنوان HTTPS للواجهة عند استخدام دومين ثابت. بدونه تعتمد الدعوات على النطاق الذي فتحه المدير. |
| `SCHOOL_TIMEZONE` | المنطقة الزمنية للمدرسة. القيمة الافتراضية `Asia/Amman`. |
| `DISCORD_WEBHOOK_URL` | اختياري لإشعارات إنشاء حساب وتفعيله. |

4. أبقِ `apiBaseUrl` فارغًا في [frontend/config.js](frontend/config.js) ليستخدم المتصفح نفس عنوان Pages للواجهة والـ API. افتح `/healthz` على رابط Pages للتحقق من الاتصال، ثم جرّب تسجيل الدخول بحساب قائم.

### التشغيل المحلي

لإعداد قاعدة محلية وحساب مدير تلقائيًا، اتبع [التشغيل المحلي في README](README.md#التشغيل-المحلي).

لاستخدام قاعدة PostgreSQL مجهزة مسبقًا، تأكد من وجود حساب مدير وطبّق [ترحيل مصادقة Pages](deploy/cloudflare-auth.sql). انسخ [.dev.vars.example](.dev.vars.example) إلى `.dev.vars` واضبط الرابط والمفاتيح. نفّذ من جذر المشروع:

```sh
npm ci
npm run dev
```

يعمل `npm run typecheck` لفحص TypeScript و`npm run build` لتجميع Pages Functions. يستخدم تشغيل localhost المعالجة المحلية إذا لم تضبط خدمة Supabase.

### Gmail SMTP

يتصل التطبيق بـ `smtp.gmail.com:465` باستخدام TLS. تحدد Cloudflare حظر SMTP الصادر على المنفذ `25` في [توثيق TCP](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/). المنفذ `465` موثق في [إعدادات Gmail](https://developers.google.com/workspace/gmail/imap/imap-smtp#server_addresses_and_ports).

1. فعّل التحقق بخطوتين على حساب Google المرسل وأنشئ [كلمة مرور تطبيق](https://support.google.com/accounts/answer/185833).
2. أضف `EMAIL_PROVIDER=gmail_smtp` و`EMAIL_FROM` و`GMAIL_APP_PASSWORD` و`REGISTRATION_ENABLED=true` في **Settings → Variables and Secrets** لمشروع Pages. أعد النشر لتطبيق الإعدادات.
3. افتح **إنشاء حساب جديد** واختبر التسجيل بعنوان تستقبل عليه البريد. يصل مفتاح تفعيل الحساب بالبريد، ويمكن إدخاله بعد تسجيل الدخول.

لتجربته محليًا استخدم نفس المتغيرات في `.dev.vars` وأعد تشغيل `npm run dev`. إذا كان Google لا يتيح كلمات مرور التطبيقات لحسابك، استخدم خيار Gmail API بإعدادات OAuth أعلاه.
