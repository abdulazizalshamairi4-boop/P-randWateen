import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { closeDb, getDb, initSchema } from './connection.js';
import { hashPassword, ARGON_OPTIONS } from '../services/auth.service.js';
import { countAdmins, createAdmin } from '../repositories/admins.repo.js';
import { setSettings } from '../repositories/settings.repo.js';
import { hasUploadedFile, saveUploadedFile } from '../repositories/uploads.repo.js';

const PRODUCT_DEFS = [
  {
    name: 'عباية وَرْد الدمشق',
    slug: 'ward-al-dimashq',
    category: 'evening',
    collection: 1,
    img: 1,
    price: 42000,
    salePrice: null,
    featured: true,
    daysAgo: 3,
    fabric: 'كريب حريري خفيف مع تطريز ذهبي يدوي على الأكمام',
    description:
      'عباية مفتوحة من الأمام بلمسة تطريز ذهبية دقيقة على الأكمام، تخيطها أيادٍ ماهرة خيطاً خيطاً. قصة انسيابية تمنحكِ حضوراً هادئاً في المناسبات واللقاءات القريبة.',
    care: 'تنظيف جاف فقط، يُكوى على حرارة منخفضة من الجهة الداخلية، يُحفظ معلقاً في مكان جاف.',
    colors: [
      { color: 'وردي ترابي', hex: '#B9848C', stocks: [4, 6, 3, 2] },
      { color: 'عاجي', hex: '#EFE6D8', stocks: [0, 3, 2, 1] },
    ],
  },
  {
    name: 'عباية عِنّاب الليل',
    slug: 'innab-al-layl',
    category: 'evening',
    collection: 2,
    img: 2,
    price: 48000,
    salePrice: 43000,
    featured: true,
    daysAgo: 9,
    fabric: 'ساتان عنابي بلمعة ناعمة وبطانة قطنية مريحة',
    description:
      'لون عنابي عميق يليق بالسهرات، بقصة A-line كلاسيكية وأساور مطوية بهدوء. خفيفة على الكتفين وتنسدل بسلاسة دون أن تفقد شكلها.',
    care: 'غسيل يدوي بماء بارد أو تنظيف جاف، لا يُستخدم المبيض، يُكوى بمكواة بخار خفيفة.',
    colors: [
      { color: 'عنابي', hex: '#6E1F2E', stocks: [5, 4, 2, 1] },
      { color: 'أسود', hex: '#1F1B1C', stocks: [2, 3, 2, 0] },
    ],
  },
  {
    name: 'عباية ضوء الصباح',
    slug: 'daw-al-sabah',
    category: 'daily',
    collection: 3,
    img: 3,
    price: 32000,
    salePrice: null,
    featured: true,
    daysAgo: 15,
    fabric: 'مزيج كتان ناعم بلون عاجي دافئ مع حاشية ذهبية رفيعة',
    description:
      'عباية يومية بلمسة عصرية: قصة واسعة مريحة وأكمام عريضة، مع حاشية ذهبية رفيعة على الفتحة الأمامية. رفيقتكِ في الصباحات والدوامات.',
    care: 'غسيل آلي على برنامج لطيف 30 درجة، يُنشر في الظل، كي متوسط الحرارة.',
    colors: [
      { color: 'عاجي', hex: '#EFE6D8', stocks: [6, 8, 5, 3] },
      { color: 'بيج', hex: '#D8C3A5', stocks: [2, 4, 3, 1] },
    ],
  },
  {
    name: 'عباية ليل مختوم بالذهب',
    slug: 'layl-makhtoom-bil-dhahab',
    category: 'evening',
    collection: 2,
    img: 4,
    price: 56000,
    salePrice: null,
    featured: true,
    daysAgo: 30,
    fabric: 'شيفون فاخر بطبقتين وتطريز ذهبي على الواجهة',
    description:
      'طبقتان من الشيفون تمنحان انسيابية ناعمة، وتطريز ذهبي ممتد على الواجهة الأمامية يخطف الأنظار بإضاءة خفيفة. لسهرات العائلة والمناسبات الكبيرة.',
    care: 'تنظيف جاف فقط، لا يُعصر ولا يُجفف بالمجفف، يُكوى من الداخل على حرارة منخفضة.',
    colors: [
      { color: 'أسود', hex: '#1F1B1C', stocks: [2, 3, 4, 2] },
      { color: 'كحلي', hex: '#1E2A44', stocks: [1, 2, 0, 1] },
    ],
  },
  {
    name: 'عباية زيتون',
    slug: 'abaya-zaytoon',
    category: 'daily',
    collection: 3,
    img: 5,
    price: 34000,
    salePrice: null,
    featured: false,
    daysAgo: 45,
    fabric: 'كريب مطفي بلون زيتي هادئ مع إغلاق خفي بأزرار',
    description:
      'قصة مريحة بلمسة عملية: إغلاق خفي بأزرار وإطلالة هادئة تصلح لكل يوم. لون زيتي مطفي ينسجم مع كل الأوشحة والإكسسوارات.',
    care: 'غسيل آلي على برنامج لطيف، يُكوى على حرارة منخفضة، يُفضل النشر على الشمّاعة.',
    colors: [
      { color: 'زيتوني', hex: '#7C8464', stocks: [3, 5, 4, 2] },
      { color: 'رملي', hex: '#C9B79C', stocks: [2, 3, 2, 1] },
    ],
  },
  {
    name: 'عباية شمبانيا مطرزة',
    slug: 'champagne-mutarriza',
    category: 'evening',
    collection: 1,
    img: 6,
    price: 59000,
    salePrice: 52000,
    featured: false,
    daysAgo: 5,
    fabric: 'كريب شمبانيا فاتح مع تطريز متناسق على الأكتاف والأساور',
    description:
      'لون شمبانيا دافئ وتطريز متناسق يلف الأكتاف والأساور بلطف. خفيفة، أنيقة، وتصلح لحفلات الزفاف والمناسبات النسائية.',
    care: 'تنظيف جاف فقط، يُحفظ مطوياً في كيس قماشي، يُكوى على حرارة منخفضة جداً.',
    colors: [
      { color: 'وردي شمبانيا', hex: '#E3B7B0', stocks: [2, 4, 3, 1] },
      { color: 'ذهبي فاتح', hex: '#D9BE93', stocks: [1, 2, 2, 0] },
    ],
  },
  {
    name: 'عباية توت بري',
    slug: 'toot-barri',
    category: 'classic',
    collection: 3,
    img: 7,
    price: 39000,
    salePrice: null,
    featured: false,
    daysAgo: 60,
    fabric: 'ساتان مطفي بلون بني فاتح مع حزام رفيع من نفس القماش',
    description:
      'عباية لفّ كلاسيكية بحزام رفيع يبرز القوام بلطف. لون توت بري هادئ يناسب النهارات والمساءات، مع لمسة فخامة بلا مبالغة.',
    care: 'تنظيف جاف أو غسيل يدوي بماء بارد، يُكوى على حرارة منخفضة، لا يُستخدم المجفف.',
    colors: [
      { color: 'بني فاتح', hex: '#9A8070', stocks: [4, 3, 2, 2] },
      { color: 'أسود', hex: '#1F1B1C', stocks: [2, 2, 1, 1] },
    ],
  },
  {
    name: 'عباية زرقة المساء',
    slug: 'zurqat-al-masa',
    category: 'classic',
    collection: 3,
    img: 8,
    price: 45000,
    salePrice: null,
    featured: false,
    daysAgo: 80,
    fabric: 'كريب كحلي فاخر مع خيط ذهبي دقيق على حواف الأكمام',
    description:
      'كحلي عميق يليق بكل المواسم، مع خيط ذهبي دقيق يرسم حواف الأكمام. قصة عصرية مستقيمة تمنح إطلالة رسمية وهادئة.',
    care: 'تنظيف جاف، يُكوى بمكواة بخار على حرارة منخفضة، يُحفظ معلقاً.',
    colors: [
      { color: 'كحلي', hex: '#1E2A44', stocks: [3, 4, 2, 2] },
      { color: 'رمادي', hex: '#6B6B73', stocks: [1, 2, 2, 1] },
    ],
  },
];

const SIZES = ['S', 'M', 'L', 'XL'];

const CATEGORY_DEFS = [
  { name: 'كلاسيك', slug: 'classic', sort: 1 },
  { name: 'سهرة', slug: 'evening', sort: 2 },
  { name: 'يومية', slug: 'daily', sort: 3 },
];

const COLLECTION_DEFS = [
  {
    title: 'أثر الحرير',
    story:
      'بدأت الحكاية من ثوب حريري ورثته الجدة، ومن لمسة تطريز لا تُنسى. في هذا الفصل نجمع القطع التي تحمل ذلك الأثر: ألوان هادئة، تطريز دقيق، وقصّات تحترم الوقار والفخامة معاً.',
    cover: 'seed-p1-a.webp',
    sort: 1,
  },
  {
    title: 'ضوء المساء',
    story:
      'حين يخفت ضوء النهار، تلمع التفاصيل الصغيرة. قطع هذا الفصل صُممت للسهرات واللقاءات المهمة: أقمشة تنسدل بنعومة وألوان عميقة تخطف الأنظار بلطف، من العنابي إلى الأسود الموشّى بالذهب.',
    cover: 'seed-p4-a.webp',
    sort: 2,
  },
  {
    title: 'خيوط الغد',
    story:
      'فصل للعبايات اللواتي يرافقنكِ في كل يوم. خامات عملية، أقمشة تتنفس، وقصّات عصرية مريحة تجعل من العباية جزءاً من إطلالتك اليومية، لا استثناءً لها.',
    cover: 'seed-p8-a.webp',
    sort: 3,
  },
];

const TESTIMONIAL_DEFS = [
  {
    customerName: 'أمل — صنعاء',
    body: 'جودة القماش فاقت توقعاتي، والعباية وصلت مطوية بعناية كأنها هدية. المقاس مطابق تماماً للدليل.',
  },
  {
    customerName: 'سارة — عدن',
    body: 'طلبتها مساءً ووصلني رد سريع على واتساب. التطريز ناعم جداً واللون أجمل من الصور.',
  },
  {
    customerName: 'هدى — تعز',
    body: 'أول مرة أطلب عباية جاهزة عبر الإنترنت وأرتاح لها. القصة محتشمة ومريحة، وبالتأكيد لي طلبات أخرى.',
  },
];

async function prepareImages({ onlyMissing = false } = {}) {
  const assetsDir = path.join(env.rootDir, 'seed-assets');
  for (let i = 1; i <= 8; i += 1) {
    const source = path.join(assetsDir, `p${i}.jpg`);
    if (!fs.existsSync(source)) continue;
    const nameA = `seed-p${i}-a.webp`;
    const nameB = `seed-p${i}-b.webp`;
    const needA = !onlyMissing || !(await hasUploadedFile(nameA));
    const needB = !onlyMissing || !(await hasUploadedFile(nameB));
    if (!needA && !needB) continue;

    const meta = await sharp(source).metadata();
    const w = meta.width || 880;
    const h = meta.height || 1184;
    if (needA) {
      // eslint-disable-next-line no-await-in-loop
      const bufA = await sharp(source)
        .resize({ width: 1000, height: 1350, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
      // eslint-disable-next-line no-await-in-loop
      await saveUploadedFile(nameA, 'image/webp', bufA);
    }
    if (needB) {
      // Second image: closer crop to show fabric and details.
      // eslint-disable-next-line no-await-in-loop
      const bufB = await sharp(source)
        .extract({
          left: Math.round(w * 0.1),
          top: Math.round(h * 0.14),
          width: Math.round(w * 0.8),
          height: Math.round(h * 0.78),
        })
        .resize({ width: 1000, height: 1350, fit: 'cover' })
        .modulate({ brightness: 1.03 })
        .webp({ quality: 80 })
        .toBuffer();
      // eslint-disable-next-line no-await-in-loop
      await saveUploadedFile(nameB, 'image/webp', bufB);
    }
  }
  const heroSource = path.join(assetsDir, 'hero.jpg');
  if (fs.existsSync(heroSource) && (!onlyMissing || !(await hasUploadedFile('hero-silk.webp')))) {
    const heroBuf = await sharp(heroSource)
      .resize({ width: 1600, height: 900, fit: 'cover' })
      .webp({ quality: 78 })
      .toBuffer();
    await saveUploadedFile('hero-silk.webp', 'image/webp', heroBuf);
  }
}

export async function seedDatabase({ force = false } = {}) {
  await initSchema();
  const db = getDb();
  const existingRow = await db.prepare('SELECT COUNT(*) AS count FROM products').get();
  const existingProducts = existingRow.count;
  const adminCount = await countAdmins();
  if (!force && (adminCount > 0 || existingProducts > 0)) {
    await prepareImages({ onlyMissing: true });
    return false;
  }

  await prepareImages({ onlyMissing: false });
  const passwordHash = await hashPassword(env.adminPassword);

  const tx = db.transaction(async () => {
    if (force) {
      await db.exec(`
        DELETE FROM order_items;
        DELETE FROM orders;
        DELETE FROM product_images;
        DELETE FROM product_variants;
        DELETE FROM products;
        DELETE FROM collections;
        DELETE FROM categories;
        DELETE FROM testimonials;
        DELETE FROM settings;
        DELETE FROM sessions;
        DELETE FROM login_attempts;
        DELETE FROM audit_log;
        DELETE FROM admins;
        DELETE FROM product_reviews;
        DELETE FROM users;
      `);
      const hasSequence = await db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'")
        .get();
      if (hasSequence) await db.exec('DELETE FROM sqlite_sequence');
    }

    await createAdmin({ username: env.adminUsername, email: env.adminEmail, passwordHash });

    const catIds = {};
    const insertCat = db.prepare('INSERT INTO categories (name, slug, sort) VALUES (?, ?, ?)');
    for (const c of CATEGORY_DEFS) {
      catIds[c.slug] = Number((await insertCat.run(c.name, c.slug, c.sort)).lastInsertRowid);
    }

    const colStmt = db.prepare(
      'INSERT INTO collections (title, story, cover_image, sort) VALUES (?, ?, ?, ?)',
    );
    const colIds = [];
    for (const c of COLLECTION_DEFS) {
      colIds.push(
        Number((await colStmt.run(c.title, c.story, `/uploads/${c.cover}`, c.sort)).lastInsertRowid),
      );
    }

    const imgStmt = db.prepare('INSERT INTO product_images (product_id, path, sort) VALUES (?, ?, ?)');
    const varStmt = db.prepare(
      `INSERT INTO product_variants (product_id, size, color, color_hex, stock, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
    );
    const prodStmt = db.prepare(
      `INSERT INTO products
        (category_id, collection_id, name, slug, description, fabric, care, price, sale_price, is_featured, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?))`,
    );

    for (const p of PRODUCT_DEFS) {
      const productRes = await prodStmt.run(
        catIds[p.category],
        colIds[p.collection - 1],
        p.name,
        p.slug,
        p.description,
        p.fabric,
        p.care,
        p.price,
        p.salePrice,
        p.featured ? 1 : 0,
        `-${p.daysAgo} days`,
      );
      const productId = Number(productRes.lastInsertRowid);
      await imgStmt.run(productId, `/uploads/seed-p${p.img}-a.webp`, 0);
      await imgStmt.run(productId, `/uploads/seed-p${p.img}-b.webp`, 1);
      for (const c of p.colors) {
        for (let idx = 0; idx < c.stocks.length; idx += 1) {
          await varStmt.run(productId, SIZES[idx], c.color, c.hex, c.stocks[idx]);
        }
      }
    }

    const testiStmt = db.prepare(
      'INSERT INTO testimonials (customer_name, body, is_visible) VALUES (?, ?, 1)',
    );
    for (const t of TESTIMONIAL_DEFS) await testiStmt.run(t.customerName, t.body);

    await setSettings({
      whatsapp_number: '967770000000',
      currency: 'ر.ي',
      delivery_fee: '2000',
      hero_kicker: 'مجموعة العبايات الفاخرة',
      hero_title: 'حكايةُ قماشٍ تُروى بخطوة',
      hero_subtitle: 'عبايات جاهزة بمقاسات مدروسة وخامات منتقاة، تصل إليكِ حيث كنتِ.',
      announcement: 'توصيل لجميع المدن • الدفع عند الاستلام',
    });
  });
  await tx();
  return true;
}

export async function seedIfNeeded() {
  const created = await seedDatabase({ force: false });
  if (created) {
    // eslint-disable-next-line no-console
    console.log('[seed] Database seeded with demo catalog and admin account.');
  }
  return created;
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const force = process.argv.includes('--reset');
  seedDatabase({ force })
    .then(async (created) => {
      // eslint-disable-next-line no-console
      console.log(created ? '[seed] Done.' : '[seed] Data already exists. Use --reset to reseed.');
      await closeDb();
    })
    .catch(async (err) => {
      // eslint-disable-next-line no-console
      console.error('[seed] Failed:', err);
      await closeDb();
      process.exitCode = 1;
    });
}

export { ARGON_OPTIONS };
