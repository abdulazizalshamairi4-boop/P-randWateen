import { z } from 'zod';
import { ORDER_STATUSES } from '../repositories/orders.repo.js';

const emptyToNull = (v) => (v === '' || v === undefined || v === null ? null : v);
const numericId = z.string().regex(/^\d{1,10}$/, 'معرّف غير صالح');

export const idParams = z.strictObject({ id: numericId });
export const imageParams = z.strictObject({ id: numericId, imageId: numericId });
export const slugParams = z.strictObject({
  slug: z
    .string()
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'رابط المنتج غير صالح'),
});

const slugString = z
  .string()
  .trim()
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'الرابط المختصر بحروف إنجليزية صغيرة وأرقام وشرطات فقط');

// ---------- Public ----------

export const listProductsQuery = z.strictObject({
  category: z
    .string()
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'التصنيف غير صالح')
    .optional(),
  size: z.string().max(40).optional(),
  q: z.string().max(80, 'نص البحث طويل جداً').optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).optional(),
  featured: z.enum(['0', '1', 'true', 'false']).optional(),
  offers: z.enum(['0', '1', 'true', 'false']).optional(),
  ids: z
    .string()
    .regex(/^\d{1,10}(,\d{1,10}){0,59}$/, 'قائمة المعرفات غير صالحة')
    .optional(),
  page: z.coerce.number().int().min(1).max(500).optional(),
});

const cartItem = z.strictObject({
  variantId: z.coerce.number().int().positive(),
  qty: z.coerce.number().int().min(1, 'الكمية يجب أن تكون 1 على الأقل').max(20, 'الحد الأقصى للكمية 20'),
});

export const quoteBody = z.strictObject({
  items: z.array(cartItem).max(30, 'عدد العناصر كبير جداً'),
});

export const orderBody = z.strictObject({
  customer: z.strictObject({
    name: z.string().trim().min(2, 'الاسم قصير جداً').max(80, 'الاسم طويل جداً'),
    phone: z
      .string()
      .trim()
      .max(20)
      .regex(/^[0-9+\-\s]{7,20}$/, 'رقم الهاتف غير صالح')
      .refine((v) => {
        const digits = v.replace(/\D/g, '');
        return digits.length >= 7 && digits.length <= 15;
      }, 'رقم الهاتف يجب أن يحتوي 7 إلى 15 رقماً'),
    city: z.string().trim().min(2, 'المدينة مطلوبة').max(60, 'اسم المدينة طويل جداً'),
    address: z.string().trim().min(5, 'العنوان قصير جداً').max(300, 'العنوان طويل جداً'),
    notes: z.string().trim().max(500, 'الملاحظات طويلة جداً').optional().default(''),
  }),
  items: z.array(cartItem).min(1, 'السلة فارغة').max(30, 'عدد العناصر كبير جداً'),
});

// ---------- Accounts & auth ----------

const emailString = z
  .string()
  .trim()
  .toLowerCase()
  .max(120, 'البريد الإلكتروني طويل جداً')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'البريد الإلكتروني غير صالح');

const phoneString = z
  .string()
  .trim()
  .max(20, 'رقم الهاتف طويل جداً')
  .regex(/^[0-9+\-\s]{7,20}$/, 'رقم الهاتف غير صالح');

export const loginBody = z.strictObject({
  identifier: z.string().trim().min(1, 'أدخل بريدك الإلكتروني').max(120, 'القيمة طويلة جداً'),
  password: z.string().min(1, 'كلمة المرور مطلوبة').max(200),
});

export const registerBody = z.strictObject({
  name: z.string().trim().min(2, 'الاسم قصير جداً').max(80, 'الاسم طويل جداً'),
  email: emailString,
  phone: phoneString.optional().or(z.literal('')).default(''),
  password: z
    .string()
    .min(8, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل')
    .max(200, 'كلمة المرور طويلة جداً'),
});

export const profileBody = z.strictObject({
  name: z.string().trim().min(2, 'الاسم قصير جداً').max(80, 'الاسم طويل جداً'),
  phone: phoneString.optional().or(z.literal('')).default(''),
});

export const reviewBody = z.strictObject({
  rating: z.coerce.number().int('التقييم يجب أن يكون رقماً صحيحاً').min(1, 'التقييم من 1 إلى 5').max(5, 'التقييم من 1 إلى 5'),
  body: z.string().trim().max(600, 'نص التقييم طويل جداً').optional().default(''),
});

export const passwordBody = z.strictObject({
  currentPassword: z.string().min(1, 'كلمة المرور الحالية مطلوبة').max(200),
  newPassword: z
    .string()
    .min(8, 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل')
    .max(200, 'كلمة المرور طويلة جداً'),
});

export const resetPasswordBody = z.strictObject({
  identifier: z.string().trim().min(1, 'أدخل بريدك الإلكتروني').max(120, 'القيمة طويلة جداً'),
  recoveryCode: z.string().trim().min(4, 'رمز الاستعادة مطلوب').max(200, 'رمز الاستعادة طويل جداً'),
  newPassword: z
    .string()
    .min(8, 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل')
    .max(200, 'كلمة المرور طويلة جداً'),
});

export const recoveryCodeBody = z.strictObject({
  recoveryCode: z
    .string()
    .trim()
    .min(8, 'رمز الاستعادة يجب أن يكون 8 أحرف على الأقل')
    .max(200, 'رمز الاستعادة طويل جداً'),
});

// ---------- Admin catalog ----------

const sizeSchema = z
  .string()
  .trim()
  .min(1, 'المقاس مطلوب')
  .max(20)
  .regex(/^\d+(?:\/\d+)*$/, 'المقاس يجب أن يتكون من أرقام وفواصل / فقط');

export const productBody = z
  .strictObject({
    name: z.string().trim().min(2, 'اسم المنتج قصير جداً').max(120, 'اسم المنتج طويل جداً'),
    slug: z
      .preprocess(
        emptyToNull,
        z
          .string()
          .trim()
          .max(120)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'الرابط المختصر بحروف إنجليزية صغيرة وأرقام وشرطات فقط')
          .nullable(),
      )
      .optional(),
    categoryId: z.coerce.number().int().positive('التصنيف مطلوب'),
    collectionId: z.preprocess(emptyToNull, z.coerce.number().int().positive().nullable()),
    description: z.string().trim().max(4000).optional().default(''),
    fabric: z.string().trim().max(300).optional().default(''),
    care: z.string().trim().max(1000).optional().default(''),
    price: z.coerce.number().int('السعر يجب أن يكون رقماً صحيحاً').min(0).max(1_000_000_000),
    salePrice: z.preprocess(
      emptyToNull,
      z.coerce.number().int('سعر التخفيض يجب أن يكون رقماً صحيحاً').min(0).max(1_000_000_000).nullable(),
    ),
    isFeatured: z.boolean().optional().default(false),
    isOffer: z.boolean().optional().default(false),
    isStory: z.boolean().optional(),
    isActive: z.boolean().optional().default(true),
    cardMedia: z.enum(['image', 'video']).optional(),
    sizes: z.array(sizeSchema).min(1, 'أضيفي مقاساً واحداً على الأقل').max(120),
  })
  .refine((d) => d.salePrice == null || d.salePrice < d.price, {
    message: 'سعر التخفيض يجب أن يكون أقل من السعر الأصلي',
    path: ['salePrice'],
  })
  .refine((d) => !d.isOffer || d.salePrice != null, {
    message: 'منتج العروض يتطلب إدخال سعر التخفيض',
    path: ['isOffer'],
  })
  .refine((d) => new Set(d.sizes).size === d.sizes.length, {
    message: 'لا يمكن تكرار المقاس نفسه',
    path: ['sizes'],
  });

export const categoryBody = z.strictObject({
  name: z.string().trim().min(2, 'اسم التصنيف قصير جداً').max(60),
  slug: slugString,
  sort: z.coerce.number().int().min(0).max(9999).optional().default(0),
});

export const collectionBody = z.strictObject({
  title: z.string().trim().min(2, 'عنوان المجموعة قصير جداً').max(100),
  story: z.string().trim().max(3000, 'الحكاية طويلة جداً').optional().default(''),
  coverImage: z.preprocess(
    emptyToNull,
    z
      .string()
      .trim()
      .max(300)
      .regex(
        /^(\/(uploads|assets)\/[A-Za-z0-9._-]+|https:\/\/cdn\.rapidfile\.cc\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+)$/,
        'مسار صورة الغلاف غير صالح',
      )
      .nullable(),
  ),
  sort: z.coerce.number().int().min(0).max(9999).optional().default(0),
});

export const testimonialBody = z.strictObject({
  customerName: z.string().trim().min(2, 'اسم العميلة قصير جداً').max(80),
  body: z.string().trim().min(5, 'نص الرأي قصير جداً').max(600, 'نص الرأي طويل جداً'),
  isVisible: z.boolean().optional().default(true),
});

// ---------- Admin uploads ----------

export const uploadSignBody = z.strictObject({
  kind: z.enum(['image', 'video'], { message: 'نوع الملف غير صالح' }),
  name: z.string().trim().min(1, 'اسم الملف مطلوب').max(200, 'اسم الملف طويل جداً'),
  size: z.number().int('حجم الملف غير صالح').positive('حجم الملف غير صالح').max(200 * 1024 * 1024, 'حجم الملف كبير جداً'),
  type: z.string().trim().max(100, 'نوع الملف غير صالح').optional().default(''),
});

// ---------- Admin orders & settings ----------

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'التاريخ بصيغة YYYY-MM-DD');

export const adminOrdersQuery = z.strictObject({
  status: z.enum(ORDER_STATUSES).optional(),
  q: z.string().max(80).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
});

export const orderStatusBody = z.strictObject({
  status: z.enum(ORDER_STATUSES, { message: 'حالة الطلب غير صالحة' }),
});

export const settingsBody = z.strictObject({
  whatsapp_number: z
    .string()
    .trim()
    .regex(/^\d{8,15}$/, 'رقم واتساب يجب أن يكون بالأرقام الدولية دون + (مثال: 9677xxxxxxx)')
    .optional(),
  currency: z.string().trim().min(1, 'العملة مطلوبة').max(10).optional(),
  delivery_fee: z.coerce.number().int().min(0).max(1_000_000).optional(),
  hero_kicker: z.string().trim().max(60, 'النص طويل جداً').optional(),
  hero_title: z.string().trim().min(2, 'العنوان قصير جداً').max(100, 'العنوان طويل جداً').optional(),
  hero_subtitle: z.string().trim().max(300, 'النص طويل جداً').optional(),
  announcement: z.string().trim().max(160, 'النص طويل جداً').optional(),
});
