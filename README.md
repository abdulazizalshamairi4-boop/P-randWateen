<div align="center" dir="rtl">

# 🌙 وتين — متجر العبايات النسائية

**متجر إلكتروني عربي متكامل للعبايات النسائية** — واجهة أنيقة بتصميم عربي أصيل، مع لوحة تحكم كاملة لإدارة المنتجات والطلبات والتقييمات.
<br>
تجربة تسوّق سلسة بالعربية (RTL)، وضع نهاري وليلي، وتصميم متجاوب مع جميع الشاشات.

<br>

![Node.js](https://img.shields.io/badge/Node.js-22.5%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla-JS-F7DF1E?logo=javascript&logoColor=black)
![Arabic](https://img.shields.io/badge/Language-العربية-8B5E3C)

</div>

---

## ✨ عن المشروع

**وتين** متجر إلكتروني متكامل مبني بواجهة خلفية بـ Express وواجهة أمامية بـ JavaScript خالص، وقاعدة بيانات SQLite عبر وحدة `node:sqlite` المدمجة في Node.js. صُمم المشروع ليكون خفيفاً وسريعاً وسهل التشغيل المحلي دون أي أدوات بناء معقدة أو مكتبات أصلية تحتاج Python أو Visual Studio.

### أبرز المزايا

| | |
|---|---|
| 🛍️ **واجهة المتجر** | صفحة رئيسية بلمسات ثلاثية الأبعاد، تصفح المنتجات مع فلترة وترتيب، صفحة منتج تفصيلية، مفضلة محفوظة في المتصفح |
| 🛒 **الطلبات** | سلة تسوّق، إتمام الطلب بتحديد المدينة والمقاس واللون، تأكيد الطلب عبر واتساب، صفحة نجاح مع رقم الطلب |
| 👤 **حسابات العميلات** | تسجيل حساب وتسجيل دخول آمن، «طلباتي» مع تتبع حالة الطلب، «حسابي»، تقييم المنتجات |
| ⭐ **التقييمات** | تقييم بالنجوم مرة واحدة لكل منتج، وعرض المتوسط على صفحة المنتج وبطاقاته |
| 🖥️ **لوحة الإدارة** | إدارة المنتجات والصور والأصناف والمجموعات والمخزون، متابعة الطلبات وتغيير حالاتها، الإعدادات، الشهادات |
| 🔐 **الأمان** | تشفير كلمات المرور بـ Argon2، تحقق بخطوتين (2FA/TOTP) للمدير، حماية CSRF، تحديد معدل الطلبات، ترويسات حماية من Helmet، رفع صور آمن |
| 🌗 **التجربة** | تصميم عربي RTL، وضع ليلي/نهاري، خطوط عربية مستضافة ذاتياً (بلا اعتماد على CDN)، وتصميم متجاوب |

---

## 🧰 التقنيات المستخدمة

**الواجهة الخلفية**
- [Node.js](https://nodejs.org) 22.5+ (وحدة `node:sqlite` المدمجة — بدون أي كود أصلي يُبنى عند التثبيت)
- [Express 5](https://expressjs.com) — خادم الـ API وخدمة الملفات
- [Argon2](https://github.com/ranisalt/node-argon2) — تشفير كلمات المرور
- [otplib](https://github.com/yeojz/otplib) — التحقق بخطوتين (TOTP)
- [Helmet](https://helmetjs.github.io) · [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit) · [csrf-csrf](https://github.com/Psifi-Solutions/csrf-csrf) — الحماية
- [Multer](https://github.com/expressjs/multer) + [sharp](https://sharp.pixelplumbing.com) + [file-type](https://github.com/sindresorhus/file-type) — رفع الصور والتحقق منها ومعالجتها
- [Zod](https://zod.dev) — التحقق من المدخلات

**الواجهة الأمامية**
- HTML + CSS + JavaScript (ES Modules) بتصميم RTL
- [Vite](https://vitejs.dev) — بناء الواجهة وتجميع الأصول
- [Three.js](https://threejs.org) · [GSAP](https://gsap.com) · [Lenis](https://lenis.darkroom.engineering) — الحركات والتأثيرات البصرية
- [Swiper](https://swiperjs.com) · [PhotoSwipe](https://photoswipe.com) — العرض والصور
- خطوط عربية مستضافة محلياً: Amiri، Cairo، Aref Ruqaa، Reem Kufi، Tajawal

---

## 🚀 التشغيل المحلي السريع

> يحتاج المشروع إلى **Node.js 22.5 أو أحدث** فقط. لا يحتاج Python ولا Visual Studio Build Tools.

```bash
# 1. تثبيت الحزم
npm install

# 2. بناء واجهة المتجر
npm run build

# 3. تهيئة قاعدة البيانات والبيانات التجريبية (مرة واحدة)
node server/db/seed.js --reset

# 4. تشغيل الخادم
npm start
```

ثم افتح المتصفح على: **http://localhost:3000**

> بعد استنساخ المستودع من GitHub لا توجد قاعدة بيانات ولا صور جاهزة، لذلك الخطوة 3 ضرورية لإنشاء المنتجات وحساب المدير. أما الحزمة `wateen-local.zip` فتحتوي عليها مسبقاً.

> إن واجهت مشكلة في تثبيت الحزم على ويندوز، استخدم:
> ```bash
> npm ci --ignore-scripts
> npm run build
> npm start
> ```

### 🗺️ الصفحات الرئيسية

| الصفحة | الرابط |
|---|---|
| المتجر | `http://localhost:3000` |
| تسجيل الدخول / إنشاء حساب | `http://localhost:3000/login.html` |
| المفضلة | `http://localhost:3000/favorites.html` |
| لوحة الإدارة | `http://localhost:3000/admin/dashboard.html` |

---

## ⚙️ متغيرات البيئة

انسخ ملف `.env.example` إلى `.env` واملأ القيم:

```env
PORT=3000
NODE_ENV=development
SESSION_SECRET=          # سلسلة عشوائية طويلة
CSRF_SECRET=             # سلسلة عشوائية طويلة
TOTP_ENC_KEY=            # مفتاح تشفير سري للـ 2FA
ADMIN_USERNAME=admin
ADMIN_EMAIL=admin@wateen.store
ADMIN_PASSWORD=          # كلمة مرور قوية للمدير
DB_PATH=./server/db/wateen.db   # قاعدة محلية للتطوير فقط
LIBSQL_URL=              # رابط قاعدة Enzonic libSQL (اتركيه فارغاً محلياً)
LIBSQL_AUTH_TOKEN=       # رمز قاعدة Enzonic libSQL
RAPIDFILE_SECRET_KEY=    # مفتاح تخزين الصور والفيديو (api.rapidfile.cc)
UPLOADS_DIR=./uploads
APP_ORIGIN=http://localhost:3000
```

> ⚠️ **مهم:** الملف `.env` وقاعدة البيانات ومجلد `uploads` غير مُدرجة في Git. غيّر جميع القيم السرية وكلمة مرور المدير قبل أي نشر حقيقي.

---

## ☁️ النشر على Enzonic (Deploy + Databases + Rapidfile)

1. ارفعي المشروع إلى GitHub (بدون `.env` و`node_modules` و`wateen.db`).
2. في **Enzonic Deploy** اربطي مستودع GitHub. الخادم يحتاج وضع الخادم (Server mode) لأنه يستمع على منفذ.
3. أنشئي قاعدة **libSQL** في Enzonic Databases، ثم انسخي رابط الاتصال والرمز.
4. أنشئي مفتاحاً في [api.rapidfile.cc](https://api.rapidfile.cc) لتخزين الصور والفيديو خارج الخادم وقاعدة البيانات.
5. أضيفي متغيرات البيئة في Enzonic Deploy:
   ```env
   NODE_ENV=production
   APP_ORIGIN=https://your-domain.enzonic.dev
   SESSION_SECRET=سلسلة عشوائية طويلة
   CSRF_SECRET=سلسلة عشوائية طويلة
   TOTP_ENC_KEY=سلسلة عشوائية طويلة
   ADMIN_USERNAME=admin
   ADMIN_EMAIL=admin@wateen.store
   ADMIN_PASSWORD=كلمة-مرور-قوية
   LIBSQL_URL=libsql://...
   LIBSQL_AUTH_TOKEN=...
   RAPIDFILE_SECRET_KEY=rk_live_...
   ```
6. عند أول تشغيل تُنشأ الجداول والبيانات التجريبية وحساب المدير تلقائياً.

> الصور والفيديو تُرفع من المتصفح مباشرة إلى Rapidfile، ولا تُخزَّن داخل قاعدة البيانات. بدون `RAPIDFILE_SECRET_KEY` يعمل الرفع محلياً بحدود صغيرة (صور 5 ميجابايت، فيديو 10 ميجابايت).

---

## 📁 هيكل المشروع

```text
wateen/
├── client/              # واجهة المتجر (HTML/CSS/JS)
│   ├── css/             # الأنماط والمتغيرات وصفحات الموقع
│   ├── js/              # منطق الصفحات والمكونات والحركات
│   └── public/          # ملفات ثابتة (الشعارات، الأيقونة)
├── admin/               # لوحة الإدارة
├── server/              # الواجهة الخلفية (Express)
│   ├── config/          # الإعدادات والبيئة
│   ├── controllers/     # معالجة الطلبات
│   ├── db/              # الاتصال بقاعدة البيانات والمخطط والبيانات الأولية
│   ├── middleware/      # المصادقة والأمان والأخطاء
│   ├── repositories/    # الوصول إلى البيانات
│   ├── routes/          # مسارات الـ API والتحقق
│   ├── services/        # منطق العمل
│   ├── app.js           # تهيئة تطبيق Express
│   └── server.js        # نقطة تشغيل الخادم
├── tests/               # اختبارات الأمان والـ API
├── uploads/             # الملفات التجريبية القديمة (اختياري)
├── vite.config.js       # إعداد بناء الواجهة
└── package.json
```

---

## 🗄️ قاعدة البيانات والبيانات الأولية

- قاعدة البيانات موجودة في `server/db/wateen.db` وتُنشأ تلقائياً من `server/db/schema.sql` عند أول تشغيل.
- لتعبئة بيانات تجريبية من الصفر (يحذف الحسابات والطلبات والتقييمات أيضاً):

```bash
node server/db/seed.js --reset
```

- حسابات الدخول التجريبية وإعدادات التحقق بخطوتين موضحة في [LOCAL-SETUP.md](./LOCAL-SETUP.md).

---

## 🧪 الاختبارات

```bash
node --test tests/security.test.mjs
```

تغطي الاختبارات المنتجات والطلبات والمخزون والمعاملات المتداخلة وصلاحيات المدير ورفع الصور.

---

## 🔒 ملاحظات الأمان

- كلمات المرور مخزنة بصيغة Argon2.
- جلسات آمنة عبر كوكيز `HttpOnly` مع حماية CSRF.
- المدير يدخل من نفس صفحة الدخول، مع تحقق بخطوتين (TOTP) ورموز استرداد.
- قفل مؤقت بعد محاولات دخول فاشلة متكررة، وسجل تدقيق (`audit_log`).
- رفع الصور يتحقق من النوع الفعلي ويعيد معالجتها بـ sharp.
- قبل النشر على الإنترنت: فعّل HTTPS، واضبط `NODE_ENV=production` و`APP_ORIGIN`، وغيّر جميع الأسرار.

---

## 📄 الترخيص

هذا المشروع مرخّص بموجب ترخيص [MIT](./LICENSE). يمكنك استخدامه ونسخه وتعديله وتوزيعه بحرية، مع الإبقاء على نص الترخيص.
