import { findProductIdBySlug } from '../repositories/products.repo.js';
import {
  createReview,
  findReviewByProductAndUser,
  getReviewSummary,
  listReviewsForProduct,
} from '../repositories/reviews.repo.js';
import { AppError } from '../middleware/errors.js';

async function requireProduct(slug) {
  const product = await findProductIdBySlug(slug);
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود أو غير متاح حالياً');
  return product;
}

export async function getProductReviews(slug, userId = null) {
  const product = await requireProduct(slug);
  const items = await listReviewsForProduct(product.id);
  const summary = await getReviewSummary(product.id);
  const mine = userId ? items.find((r) => r.userId === userId) || null : null;
  return { items, summary, myReview: mine };
}

export async function addProductReview(slug, userId, { rating, body }) {
  const product = await requireProduct(slug);
  if (await findReviewByProductAndUser(product.id, userId)) {
    throw new AppError(409, 'ALREADY_REVIEWED', 'لقد قيّمت هذا المنتج من قبل، شكراً لك');
  }
  await createReview({ productId: product.id, userId, rating, body: body?.trim() || '' });
  return getProductReviews(slug, userId);
}
