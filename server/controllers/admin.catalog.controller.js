import crypto from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { AppError, asyncHandler } from '../middleware/errors.js';
import { intQueryParam } from '../middleware/validate.js';
import {
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  processAndSaveImage,
  removeUploadedFile,
  saveProductVideo,
} from '../middleware/upload.js';
import { logger } from '../middleware/logger.js';
import {
  createDirectUpload,
  directUploadsEnabled,
  resolveMediaType,
  uploadBufferDirect,
  verifyRemoteUpload,
} from '../services/media.service.js';
import {
  addProductImage,
  createProduct,
  countProductImages,
  deactivateProduct,
  deleteProductImage,
  findProductAdminById,
  findProductIdBySlug,
  listAllProductsAdmin,
  updateProduct,
  updateProductVideo,
} from '../repositories/products.repo.js';
import {
  countProductsInCategory,
  createCategory,
  deleteCategory,
  findCategoryById,
  findCategoryBySlug,
  listCategories,
  updateCategory,
} from '../repositories/categories.repo.js';
import {
  createCollection,
  deleteCollection,
  findCollectionById,
  listCollections,
  updateCollection,
} from '../repositories/collections.repo.js';
import {
  createTestimonial,
  deleteTestimonial,
  findTestimonialById,
  listAllTestimonials,
  updateTestimonial,
} from '../repositories/testimonials.repo.js';
import { deleteReviewById, listAllReviewsAdmin } from '../repositories/reviews.repo.js';
import { addAuditLog } from '../repositories/admins.repo.js';

const MAX_IMAGES_PER_PRODUCT = 12;

function autoSlug() {
  return `abaya-${crypto.randomBytes(3).toString('hex')}`;
}

async function uniqueSlug(base, excludeId = null) {
  const root = base || autoSlug();
  let slug = root;
  let n = 2;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const existing = await findProductIdBySlug(slug);
    if (!existing || existing.id === excludeId) return slug;
    slug = `${root}-${n}`;
    n += 1;
  }
}

async function logAdmin(req, action, detail) {
  await addAuditLog({ action, detail: `${detail} by=${req.admin?.username || 'admin'}`, ip: req.ip });
}

// ---------- Products ----------

export const listProductsAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: await listAllProductsAdmin() });
});

export const createProductHandler = asyncHandler(async (req, res) => {
  const data = req.validatedBody;
  if (!(await findCategoryById(data.categoryId))) {
    throw new AppError(400, 'INVALID_CATEGORY', 'التصنيف المحدد غير موجود');
  }
  if (data.collectionId != null && !(await findCollectionById(data.collectionId))) {
    throw new AppError(400, 'INVALID_COLLECTION', 'المجموعة المحددة غير موجودة');
  }
  const slug = await uniqueSlug(data.slug || autoSlug());
  const id = await createProduct({ ...data, slug }, data.sizes);
  await logAdmin(req, 'product_created', `id=${id} slug=${slug}`);
  res.status(201).json({ product: await findProductAdminById(id) });
});

export const updateProductHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = await findProductAdminById(id);
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
  const data = req.validatedBody;
  if (!(await findCategoryById(data.categoryId))) {
    throw new AppError(400, 'INVALID_CATEGORY', 'التصنيف المحدد غير موجود');
  }
  if (data.collectionId != null && !(await findCollectionById(data.collectionId))) {
    throw new AppError(400, 'INVALID_COLLECTION', 'المجموعة المحددة غير موجودة');
  }
  const slug = await uniqueSlug(data.slug || existing.slug, id);
  await updateProduct(id, { ...data, slug }, data.sizes);
  await logAdmin(req, 'product_updated', `id=${id} slug=${slug}`);
  res.json({ product: await findProductAdminById(id) });
});

export const deleteProductHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = await findProductAdminById(id);
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
  await deactivateProduct(id);
  await logAdmin(req, 'product_hidden', `id=${id}`);
  res.json({ ok: true });
});

export const signUploadHandler = asyncHandler(async (req, res) => {
  if (!directUploadsEnabled()) {
    return res.json({ storage: 'local', limits: { image: MAX_IMAGE_BYTES, video: MAX_VIDEO_BYTES } });
  }
  const result = await createDirectUpload(req.validatedBody);
  return res.json(result);
});

export const forwardUploadHandler = asyncHandler(async (req, res) => {
  if (!directUploadsEnabled()) {
    throw new AppError(503, 'UPLOAD_STORAGE_NOT_CONFIGURED', 'تخزين الملفات غير مُفعّل.');
  }
  const file = req.file;
  if (!file) throw new AppError(400, 'NO_FILES', 'لم يتم اختيار ملف');
  const kind = req.body?.kind === 'video' ? 'video' : 'image';
  const resolved = resolveMediaType(kind, file.mimetype, file.originalname);
  if (!resolved) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      kind === 'image'
        ? 'الصور المسموحة: JPEG/JPG أو PNG أو WebP أو AVIF أو HEIC/HEIF'
        : 'الفيديوهات المسموحة: MP4 أو WebM أو MOV',
    );
  }
  if (file.size > resolved.maxBytes) {
    throw new AppError(
      400,
      'FILE_TOO_LARGE',
      kind === 'image'
        ? `حجم الصورة يتجاوز الحد المسموح (${Math.round(resolved.maxBytes / (1024 * 1024))} ميجابايت)`
        : `حجم الفيديو يتجاوز الحد المسموح (${Math.round(resolved.maxBytes / (1024 * 1024))} ميجابايت)`,
    );
  }
  const detected = await fileTypeFromBuffer(file.buffer);
  const realType = String(detected?.mime || resolved.type).toLowerCase();
  const typeOk = kind === 'image' ? realType.startsWith('image/') : realType.startsWith('video/');
  if (!typeOk) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      kind === 'image' ? 'الملف المرفوع ليس صورة صالحة' : 'الملف المرفوع ليس فيديو صالحاً',
    );
  }
  let result;
  try {
    result = await uploadBufferDirect(file.buffer, {
      kind,
      name: file.originalname || undefined,
      type: resolved.type,
    });
  } catch (err) {
    logger.warn({ err, kind, size: file.size, mime: file.mimetype }, 'media forward failed');
    await logAdmin(req, 'media_forward_failed', `kind=${kind} size=${file.size} code=${err?.code || 'ERROR'}`);
    throw err;
  }
  await logAdmin(req, 'media_forwarded', `kind=${kind} size=${file.size}`);
  res.status(201).json(result);
});

export const uploadProductImagesHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = await findProductAdminById(id);
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
  const directUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (directUrl) {
    const imagePath = await verifyRemoteUpload(directUrl, 'image');
    const current = await countProductImages(id);
    if (current + 1 > MAX_IMAGES_PER_PRODUCT) {
      throw new AppError(400, 'TOO_MANY_IMAGES', `الحد الأقصى ${MAX_IMAGES_PER_PRODUCT} صورة للمنتج الواحد`);
    }
    await addProductImage(id, imagePath);
    await logAdmin(req, 'product_images_added', `id=${id} count=1 mode=direct`);
    return res.status(201).json({ product: await findProductAdminById(id) });
  }
  const files = req.files || [];
  logger.info({
    productId: id,
    fileCount: files.length,
    files: files.map((file) => ({ name: file.originalname, mime: file.mimetype, size: file.size })),
  }, 'product image upload received');
  if (!files.length) throw new AppError(400, 'NO_FILES', 'لم يتم اختيار أي صورة');
  const current = await countProductImages(id);
  if (current + files.length > MAX_IMAGES_PER_PRODUCT) {
    throw new AppError(400, 'TOO_MANY_IMAGES', `الحد الأقصى ${MAX_IMAGES_PER_PRODUCT} صورة للمنتج الواحد`);
  }
  const saved = [];
  try {
    for (const file of files) {
      // eslint-disable-next-line no-await-in-loop
      const imagePath = await processAndSaveImage(file.buffer);
      saved.push(imagePath);
      await addProductImage(id, imagePath);
    }
  } catch (err) {
    for (const p of saved) await removeUploadedFile(p);
    throw err;
  }
  await logAdmin(req, 'product_images_added', `id=${id} count=${saved.length}`);
  res.status(201).json({ product: await findProductAdminById(id) });
});

export const deleteProductImageHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const imageId = intQueryParam(req.params.imageId, 'معرّف الصورة');
  const row = await deleteProductImage(id, imageId);
  if (!row) throw new AppError(404, 'IMAGE_NOT_FOUND', 'الصورة غير موجودة');
  await removeUploadedFile(row.path);
  await logAdmin(req, 'product_image_deleted', `product=${id} image=${imageId}`);
  res.json({ product: await findProductAdminById(id) });
});

export const uploadProductVideoHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = await findProductAdminById(id);
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
  const directUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const rawMuted = req.body?.muted;
  const muted = !(rawMuted === false || rawMuted === 'false' || rawMuted === 0 || rawMuted === '0');
  if (directUrl) {
    const videoPath = await verifyRemoteUpload(directUrl, 'video');
    try {
      await updateProductVideo(id, videoPath, muted);
    } catch (err) {
      await removeUploadedFile(videoPath);
      throw err;
    }
    if (existing.video?.path && existing.video.path !== videoPath) {
      await removeUploadedFile(existing.video.path);
    }
    await logAdmin(req, 'product_video_updated', `id=${id} mode=direct`);
    return res.json({ product: await findProductAdminById(id) });
  }
  if (!req.file) throw new AppError(400, 'NO_FILES', 'لم يتم اختيار فيديو');
  logger.info({
    productId: id,
    name: req.file.originalname,
    mime: req.file.mimetype,
    size: req.file.size,
  }, 'product video upload received');

  const saved = await saveProductVideo(req.file.buffer);
  try {
    await updateProductVideo(id, saved.path, muted);
  } catch (err) {
    await removeUploadedFile(saved.path);
    throw err;
  }
  if (existing.video?.path) await removeUploadedFile(existing.video.path);
  await logAdmin(req, 'product_video_updated', `id=${id}`);
  res.json({ product: await findProductAdminById(id) });
});

export const deleteProductVideoHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = await findProductAdminById(id);
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
  if (existing.video?.path) {
    await updateProductVideo(id, null, true);
    await removeUploadedFile(existing.video.path);
  }
  await logAdmin(req, 'product_video_deleted', `id=${id}`);
  res.json({ product: await findProductAdminById(id) });
});

// ---------- Categories ----------

export const listCategoriesAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: await listCategories() });
});

export const createCategoryHandler = asyncHandler(async (req, res) => {
  const data = req.validatedBody;
  if (await findCategoryBySlug(data.slug)) {
    throw new AppError(409, 'SLUG_TAKEN', 'هذا الرابط المختصر مستخدم لتصنيف آخر');
  }
  const category = await createCategory(data);
  await logAdmin(req, 'category_created', `id=${category.id}`);
  res.status(201).json({ category });
});

export const updateCategoryHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = await findCategoryById(id);
  if (!existing) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'التصنيف غير موجود');
  const data = req.validatedBody;
  const clash = await findCategoryBySlug(data.slug);
  if (clash && clash.id !== id) {
    throw new AppError(409, 'SLUG_TAKEN', 'هذا الرابط المختصر مستخدم لتصنيف آخر');
  }
  const category = await updateCategory(id, data);
  await logAdmin(req, 'category_updated', `id=${id}`);
  res.json({ category });
});

export const deleteCategoryHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = await findCategoryById(id);
  if (!existing) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'التصنيف غير موجود');
  if ((await countProductsInCategory(id)) > 0) {
    throw new AppError(409, 'CATEGORY_IN_USE', 'لا يمكن حذف تصنيف يحتوي منتجات. انقلي المنتجات أولاً.');
  }
  await deleteCategory(id);
  await logAdmin(req, 'category_deleted', `id=${id}`);
  res.json({ ok: true });
});

// ---------- Collections ----------

export const listCollectionsAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: await listCollections() });
});

export const createCollectionHandler = asyncHandler(async (req, res) => {
  const collection = await createCollection(req.validatedBody);
  await logAdmin(req, 'collection_created', `id=${collection.id}`);
  res.status(201).json({ collection });
});

export const updateCollectionHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  if (!(await findCollectionById(id))) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'المجموعة غير موجودة');
  const collection = await updateCollection(id, req.validatedBody);
  await logAdmin(req, 'collection_updated', `id=${id}`);
  res.json({ collection });
});

export const deleteCollectionHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  if (!(await findCollectionById(id))) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'المجموعة غير موجودة');
  await deleteCollection(id);
  await logAdmin(req, 'collection_deleted', `id=${id}`);
  res.json({ ok: true });
});

export const uploadCollectionCoverHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = await findCollectionById(id);
  if (!existing) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'المجموعة غير موجودة');
  const directUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  let coverImage;
  if (directUrl) {
    coverImage = await verifyRemoteUpload(directUrl, 'image');
  } else {
    const file = req.file;
    if (!file) throw new AppError(400, 'NO_FILES', 'لم يتم اختيار صورة');
    coverImage = await processAndSaveImage(file.buffer);
  }
  const collection = await updateCollection(id, {
    title: existing.title,
    story: existing.story,
    coverImage,
    sort: existing.sort,
  });
  await logAdmin(req, 'collection_cover_updated', `id=${id}`);
  res.json({ collection });
});

// ---------- Testimonials ----------

export const listTestimonialsAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: await listAllTestimonials() });
});

export const createTestimonialHandler = asyncHandler(async (req, res) => {
  const testimonial = await createTestimonial(req.validatedBody);
  await logAdmin(req, 'testimonial_created', `id=${testimonial.id}`);
  res.status(201).json({ testimonial });
});

export const updateTestimonialHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  if (!(await findTestimonialById(id))) throw new AppError(404, 'TESTIMONIAL_NOT_FOUND', 'الرأي غير موجود');
  const testimonial = await updateTestimonial(id, req.validatedBody);
  await logAdmin(req, 'testimonial_updated', `id=${id}`);
  res.json({ testimonial });
});

export const deleteTestimonialHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  if (!(await findTestimonialById(id))) throw new AppError(404, 'TESTIMONIAL_NOT_FOUND', 'الرأي غير موجود');
  await deleteTestimonial(id);
  await logAdmin(req, 'testimonial_deleted', `id=${id}`);
  res.json({ ok: true });
});

// ---------- Product reviews ----------

export const listReviewsAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: await listAllReviewsAdmin() });
});

export const deleteReviewHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const removed = await deleteReviewById(id);
  if (!removed) throw new AppError(404, 'REVIEW_NOT_FOUND', 'التقييم غير موجود');
  await logAdmin(req, 'review_deleted', `id=${id}`);
  res.json({ ok: true });
});
