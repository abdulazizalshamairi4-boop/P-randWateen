import crypto from 'node:crypto';
import { AppError, asyncHandler } from '../middleware/errors.js';
import { intQueryParam } from '../middleware/validate.js';
import { processAndSaveImage, removeUploadedFile } from '../middleware/upload.js';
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
import { addAuditLog } from '../repositories/admins.repo.js';

const MAX_IMAGES_PER_PRODUCT = 12;

function autoSlug() {
  return `abaya-${crypto.randomBytes(3).toString('hex')}`;
}

function uniqueSlug(base, excludeId = null) {
  const root = base || autoSlug();
  let slug = root;
  let n = 2;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const existing = findProductIdBySlug(slug);
    if (!existing || existing.id === excludeId) return slug;
    slug = `${root}-${n}`;
    n += 1;
  }
}

function logAdmin(req, action, detail) {
  addAuditLog({ action, detail: `${detail} by=${req.admin?.username || 'admin'}`, ip: req.ip });
}

// ---------- Products ----------

export const listProductsAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: listAllProductsAdmin() });
});

export const createProductHandler = asyncHandler(async (req, res) => {
  const data = req.validatedBody;
  if (!findCategoryById(data.categoryId)) {
    throw new AppError(400, 'INVALID_CATEGORY', 'التصنيف المحدد غير موجود');
  }
  if (data.collectionId != null && !findCollectionById(data.collectionId)) {
    throw new AppError(400, 'INVALID_COLLECTION', 'المجموعة المحددة غير موجودة');
  }
  const slug = uniqueSlug(data.slug || autoSlug());
  const id = createProduct({ ...data, slug }, data.variants);
  logAdmin(req, 'product_created', `id=${id} slug=${slug}`);
  res.status(201).json({ product: findProductAdminById(id) });
});

export const updateProductHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = findProductAdminById(id);
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
  const data = req.validatedBody;
  if (!findCategoryById(data.categoryId)) {
    throw new AppError(400, 'INVALID_CATEGORY', 'التصنيف المحدد غير موجود');
  }
  if (data.collectionId != null && !findCollectionById(data.collectionId)) {
    throw new AppError(400, 'INVALID_COLLECTION', 'المجموعة المحددة غير موجودة');
  }
  const slug = uniqueSlug(data.slug || existing.slug, id);
  updateProduct(id, { ...data, slug }, data.variants);
  logAdmin(req, 'product_updated', `id=${id} slug=${slug}`);
  res.json({ product: findProductAdminById(id) });
});

export const deleteProductHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = findProductAdminById(id);
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
  deactivateProduct(id);
  logAdmin(req, 'product_hidden', `id=${id}`);
  res.json({ ok: true });
});

export const uploadProductImagesHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = findProductAdminById(id);
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
  const files = req.files || [];
  if (!files.length) throw new AppError(400, 'NO_FILES', 'لم يتم اختيار أي صورة');
  const current = countProductImages(id);
  if (current + files.length > MAX_IMAGES_PER_PRODUCT) {
    throw new AppError(400, 'TOO_MANY_IMAGES', `الحد الأقصى ${MAX_IMAGES_PER_PRODUCT} صورة للمنتج الواحد`);
  }
  const saved = [];
  try {
    for (const file of files) {
      // eslint-disable-next-line no-await-in-loop
      const path = await processAndSaveImage(file.buffer);
      saved.push(path);
      addProductImage(id, path);
    }
  } catch (err) {
    for (const p of saved) await removeUploadedFile(p);
    throw err;
  }
  logAdmin(req, 'product_images_added', `id=${id} count=${saved.length}`);
  res.status(201).json({ product: findProductAdminById(id) });
});

export const deleteProductImageHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const imageId = intQueryParam(req.params.imageId, 'معرّف الصورة');
  const row = deleteProductImage(id, imageId);
  if (!row) throw new AppError(404, 'IMAGE_NOT_FOUND', 'الصورة غير موجودة');
  await removeUploadedFile(row.path);
  logAdmin(req, 'product_image_deleted', `product=${id} image=${imageId}`);
  res.json({ product: findProductAdminById(id) });
});

// ---------- Categories ----------

export const listCategoriesAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: listCategories() });
});

export const createCategoryHandler = asyncHandler(async (req, res) => {
  const data = req.validatedBody;
  if (findCategoryBySlug(data.slug)) {
    throw new AppError(409, 'SLUG_TAKEN', 'هذا الرابط المختصر مستخدم لتصنيف آخر');
  }
  const category = createCategory(data);
  logAdmin(req, 'category_created', `id=${category.id}`);
  res.status(201).json({ category });
});

export const updateCategoryHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = findCategoryById(id);
  if (!existing) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'التصنيف غير موجود');
  const data = req.validatedBody;
  const clash = findCategoryBySlug(data.slug);
  if (clash && clash.id !== id) {
    throw new AppError(409, 'SLUG_TAKEN', 'هذا الرابط المختصر مستخدم لتصنيف آخر');
  }
  const category = updateCategory(id, data);
  logAdmin(req, 'category_updated', `id=${id}`);
  res.json({ category });
});

export const deleteCategoryHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = findCategoryById(id);
  if (!existing) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'التصنيف غير موجود');
  if (countProductsInCategory(id) > 0) {
    throw new AppError(409, 'CATEGORY_IN_USE', 'لا يمكن حذف تصنيف يحتوي منتجات. انقلي المنتجات أولاً.');
  }
  deleteCategory(id);
  logAdmin(req, 'category_deleted', `id=${id}`);
  res.json({ ok: true });
});

// ---------- Collections ----------

export const listCollectionsAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: listCollections() });
});

export const createCollectionHandler = asyncHandler(async (req, res) => {
  const collection = createCollection(req.validatedBody);
  logAdmin(req, 'collection_created', `id=${collection.id}`);
  res.status(201).json({ collection });
});

export const updateCollectionHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  if (!findCollectionById(id)) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'المجموعة غير موجودة');
  const collection = updateCollection(id, req.validatedBody);
  logAdmin(req, 'collection_updated', `id=${id}`);
  res.json({ collection });
});

export const deleteCollectionHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  if (!findCollectionById(id)) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'المجموعة غير موجودة');
  deleteCollection(id);
  logAdmin(req, 'collection_deleted', `id=${id}`);
  res.json({ ok: true });
});

export const uploadCollectionCoverHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const existing = findCollectionById(id);
  if (!existing) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'المجموعة غير موجودة');
  const file = req.file;
  if (!file) throw new AppError(400, 'NO_FILES', 'لم يتم اختيار صورة');
  const coverImage = await processAndSaveImage(file.buffer);
  const collection = updateCollection(id, {
    title: existing.title,
    story: existing.story,
    coverImage,
    sort: existing.sort,
  });
  logAdmin(req, 'collection_cover_updated', `id=${id}`);
  res.json({ collection });
});

// ---------- Testimonials ----------

export const listTestimonialsAdminHandler = asyncHandler(async (req, res) => {
  res.json({ items: listAllTestimonials() });
});

export const createTestimonialHandler = asyncHandler(async (req, res) => {
  const testimonial = createTestimonial(req.validatedBody);
  logAdmin(req, 'testimonial_created', `id=${testimonial.id}`);
  res.status(201).json({ testimonial });
});

export const updateTestimonialHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  if (!findTestimonialById(id)) throw new AppError(404, 'TESTIMONIAL_NOT_FOUND', 'الرأي غير موجود');
  const testimonial = updateTestimonial(id, req.validatedBody);
  logAdmin(req, 'testimonial_updated', `id=${id}`);
  res.json({ testimonial });
});

export const deleteTestimonialHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  if (!findTestimonialById(id)) throw new AppError(404, 'TESTIMONIAL_NOT_FOUND', 'الرأي غير موجود');
  deleteTestimonial(id);
  logAdmin(req, 'testimonial_deleted', `id=${id}`);
  res.json({ ok: true });
});
